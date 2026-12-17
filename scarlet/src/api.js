import { reviewTheme } from "../../lib/review-theme.js";
import { tones, day } from "./domain.js";
import { brief } from "./insights.js";
import { states as steps } from "../../lib/core.js";
export { steps };
export const verify = import.meta.env.MODE !== "existing";
export const departments = ["公关部", "客服部", "研发部"];
let since = 0,
  scan = 0,
  cursor = 0,
  cache = [],
  generation = 0,
  serial = Promise.resolve(),
  revision = 0,
  uid = "";
function reset() {
  cache = [];
  since = scan = cursor = 0;
  generation++;
}
async function request(path, body) {
  const r = await fetch("/api/" + path, {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data =
    r.status === 204
      ? {}
      : await r.json().catch(() => {
          throw Object.assign(Error("原站响应异常，请检查连接"), {
            status: r.status,
          });
        });
  if (!r.ok) {
    if (r.status === 401) reset();
    throw Object.assign(Error(data.error || "请求失败"), { status: r.status });
  }
  return data;
}
export const loadIntake = () => request("console?view=intake");
export async function send(op, value) {
  if (verify) throw Error("当前为只读验收版，未向服务器写入");
  const response = await request("console", { op, value });
  if (op === "repairCovers" || op === "summarizePending") reset();
  return response;
}
function normalize(p) {
  const time = Number(p.at),
    published = Date.parse(p.publishedAt) || time;
  const cleanUrl =
    [p.webUrl, p.url].find(
      (x) => typeof x === "string" && /^https:\/\//i.test(x),
    ) || "";
  return {
    id: p.id,
    jump: p.jump,
    device: p.deviceId,
    keyword: p.keyword,
    model: p.model || "未识别",
    issue: p.issue || "其他",
    time,
    collected: time,
    published,
    platform:
      p.platform === "xhs"
        ? "小红书"
        : p.platform === "dy"
          ? "抖音"
          : String(p.platform),
    kind:
      p.kind === "短视频"
        ? "视频"
        : p.kind === "评论"
          ? "评论"
          : p.kind === "深度测评"
            ? "深度测评"
            : p.kind === "转发"
              ? "转发"
              : "图文",
    tone: tones[p.mood] || "中性",
    author: p.author || "未识别",
    followers: p.followers || 0,
    likes: p.likes || 0,
    comments: p.comments || 0,
    saves: p.favorites || 0,
    shares: p.shares || 0,
    text: [p.title, p.text].filter(Boolean).join(" · "),
    url: cleanUrl,
    summary: p.summary,
    theme: reviewTheme(p),
    aiRisk: p.aiRisk,
    media: p.coverCached ? "/api/covers?id=" + encodeURIComponent(p.id) : "",
    coverOnly: true,
    geo:
      Array.isArray(p.geo) &&
      p.geo.length === 2 &&
      p.geo.every(Number.isFinite) &&
      Math.abs(p.geo[0]) <= 180 &&
      Math.abs(p.geo[1]) <= 90
        ? p.geo
        : undefined,
    parentId: p.repostOf || (p.parentId ? p.platform + ":" + p.parentId : null),
  };
}
function normalized(d, rows) {
  const tickets = new Map(d.tickets.map((t) => [t.id, t])),
    posts = rows.slice().sort((a, b) => b.time - a.time);
  const alerts = d.alerts.map((a) => ({
    id: a.id,
    key: a.key,
    rule: a.type,
    detail: a.detail,
    level: a.lv + 1,
    time: a.at,
    source: a.post,
    status:
      tickets.get(a.id)?.step === 3
        ? "已解除"
        : tickets.has(a.id)
          ? "已转工单"
          : "待确认",
    responded: tickets.get(a.id)?.history?.[0]?.at,
  }));
  const orders = d.tickets.map((t) => ({
    ...t,
    owner: t.person,
    status: steps[t.step],
    time: t.at,
  }));
  const state = {
    posts,
    audit: d.audit || [],
    health: d.health || [],
    version: d.version,
    zeroActions: !!d.zeroActions,
    collectNow: d.collectNow,
    tracked: d.tracked,
    serverMs: d.serverMs,
    alerts,
    orders,
    rules: d.rules,
    keywords: d.keywords,
    devices: d.devices,
    interval: d.collectIntervalSeconds / 60,
    window: d.collectionWindow,
    feishu: d.feishu,
    ai: d.ai,
  };
  const now = Date.now(),
    start = Math.floor((now + 8 * 3600000) / day) * day - 8 * 3600000;
  state.briefs = [18, 8].map((h) => {
    let time = start + h * 3600000;
    if (time > now) time -= day;
    return brief(
      { ...state, alerts: [], orders: [] },
      time,
      h === 8 ? "晨报" : "晚报",
    );
  });
  return state;
}
async function load(progress) {
  const seq = generation,
    start = performance.now();
  const guard = () => {
    if (seq !== generation) throw Error("登录状态已变化");
  };
  let after = cursor,
    stamp = since,
    scanFrom = scan,
    d;
  let records = new Map(cache.map((p) => [p.id, p]));
  const add = (rows) => {
    for (const p of rows) records.set(p.id, normalize(p));
  };
  do {
    d = await request(
      "console?cursor=" +
        after +
        "&view=zero&since=" +
        stamp +
        "&scan=" +
        scanFrom,
    );
    guard();
    if (
      ![d.posts, d.tickets, d.alerts].every(Array.isArray) ||
      !Number.isSafeInteger(d.cursor) ||
      (!d.reset && d.cursor < after) ||
      (d.more && d.cursor === after)
    )
      throw Error("线上接口版本不兼容");
    if (d.reset) records.clear();
    add(d.posts);
    if (d.version === 5) {
      stamp = d.since;
      scanFrom = d.scan || 0;
      add(d.patches);
      for (const id of d.removed) records.delete(id);
      let before = d.before;
      while (before) {
        progress?.({ today: d.today, total: d.count, done: records.size });
        const page = await request("console?view=zero&before=" + before);
        guard();
        if (
          !Number.isSafeInteger(page.before) ||
          page.before >= before ||
          page.before < 0
        )
          throw Error("历史分页异常");
        add(page.posts);
        before = page.before;
      }
      if (
        !d.tracked &&
        !d.reset &&
        !d.more &&
        d.count !== undefined &&
        records.size !== d.count
      ) {
        reset();
        return load(progress);
      }
    }
    after = d.cursor;
  } while (d.more);
  const rows = Array.from(records.values());
  const data = normalized(d, rows);
  data.latency = Math.round(performance.now() - start);
  cache = rows;
  cursor = after;
  since = stamp;
  scan = scanFrom;
  return { rev: ++revision, data };
}
let sandboxEntered = false;
export async function api(path, x) {
  if (
    import.meta.env.MODE === "sandbox" &&
    ["info", "login", "logout"].includes(path)
  ) {
    if (path !== "info") {
      reset();
      sandboxEntered = path === "login";
    }
    return {
      auth: sandboxEntered,
      user: "演示员",
      role: "admin",
      verify: true,
    };
  }
  if (path === "login") {
    reset();
    return request("auth/login", { username: x.user, password: x.password });
  }
  if (path === "logout") {
    reset();
    return request("auth/logout", {});
  }
  if (path === "info") {
    const info = await request("auth/session");
    if (!info.authenticated || uid !== info.user) reset();
    uid = info.user;
    return {
      auth: info.authenticated,
      user: info.user,
      role: info.role || "admin",
      verify,
    };
  }
  if (path === "advisor") {
    const out = await send(
      "ai",
      JSON.stringify({ 任务: x.mode, 问题: x.question, 数据: x.summary }).slice(
        0,
        9000,
      ),
    );
    return { answer: out.result };
  }
  if (path === "state") {
    serial = serial.catch(() => {}).then(() => load(x));
    return serial;
  }
  throw Error("原系统暂不支持此操作");
}
