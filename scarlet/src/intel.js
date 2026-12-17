import { midnight, models, issues } from "../../lib/core.js";
import { day, hour, label, fmt, pct, levels, platforms } from "./domain.js";
import { by, neg, recent } from "./insights.js";

export const roles = [
  "首席情报官",
  "事件分析师",
  "内容审核员",
  "处置协调员",
  "设备运维助手",
  "产品质量分析师",
  "实时数据播报员",
  "舆情分析师",
  "实时监测员",
  "危机处置顾问",
  "舆情分析师",
  "管理层汇报秘书",
  "系统运维助手",
  "内容审核员",
];
export const prompts = [
  "今天有什么事情需要处理？",
  "当前事件有哪些风险？",
  "分析当前筛选内容",
  "还有哪些工单没处理？",
  "哪台采集手机出问题了？",
  "当前机型有哪些质量反馈？",
  "全屏汇报",
  "为什么今天负面增加了？",
  "哪些问题可能爆发？",
  "生成应对方案",
  "分析当前样本",
  "生成管理层 PPT",
  "设备运行情况",
  "当前样本有什么风险？",
];

export function deviceSummary(d, now) {
  const enabled = d.devices.filter((m) => m.active);
  const offline = enabled.filter(
    (m) => !m.beat || now - m.beat > 3000 * m.frequency,
  );
  const collecting = enabled.filter(
    (m) =>
      !offline.includes(m) &&
      /正在采集|采集中|开始新一轮|立即采集整轮|视频补采|采集进度|搜索中|正在搜索|抓取中|采集第/.test(
        m.task || "",
      ),
  );
  return { enabled, offline, collecting };
}
const describe = (rows) =>
  rows.length
    ? rows.length +
      " 条，负面 " +
      neg(rows).length +
      " 条，占比 " +
      pct(neg(rows).length, rows.length)
    : "暂无样本";
export function mission(d, events, now, marks = [], history = []) {
  const begin = midnight(now);
  const today = d.posts.filter((p) => p.time >= begin && p.time <= now);
  const rows = recent(d.posts, now),
    previous = recent(d.posts, now - day);
  const pending = d.orders.filter((x) => x.step !== 3);
  const active = d.alerts
    .filter((x) => x.status !== "已解除")
    .sort((a, b) => b.level - a.level || b.time - a.time);
  const priority = events
    .filter((g) => g.active.length || g.tags.length || g.today.length)
    .sort(
      (a, b) =>
        b.level - a.level ||
        b.tags.length - a.tags.length ||
        b.today.length - a.today.length,
    );
  const saved = new Set(marks);
  const past = new Set(
    history
      .filter((x) => x.at >= begin - day && x.at < begin)
      .map((x) => x.key),
  );
  const watched = new Set(
    history.filter((h) => h.at >= begin - day).map((h) => h.key),
  );
  const tracked = events.filter(
    (g) => watched.has(g.key) || g.list.some((p) => saved.has(p.id)),
  );
  const yesterday = tracked.filter((g) => past.has(g.key));
  const devices = deviceSummary(d, now);
  const top = priority[0];
  const diff =
    rows.length && previous.length
      ? 100 *
        (neg(rows).length / rows.length -
          neg(previous).length / previous.length)
      : null;
  const delta =
    diff === null
      ? "上一时段或本期无样本，无法比较。"
      : Math.abs(diff) < 0.05
        ? "负面占比与前 24 小时基本持平。"
        : "负面占比较前 24 小时" +
          (diff > 0 ? "上升" : "下降") +
          Math.abs(diff).toFixed(1) +
          " 个百分点。";
  const tip = top
    ? "优先核查" +
      top.key +
      "。近 24 小时有 " +
      top.today.length +
      " 条负面，" +
      top.active.length +
      " 条预警未解除。"
    : "近 24 小时未发现需要优先核查的负面事件。";
  const brief =
    "近 24 小时入库" +
    describe(rows) +
    "。" +
    delta +
    tip +
    "还有 " +
    pending.length +
    " 张工单待办，" +
    devices.offline.length +
    " 台设备心跳异常。" +
    (yesterday.length
      ? "昨天查看的 " +
        yesterday[0].key +
        " 今天新增 " +
        yesterday[0].list.filter((p) => p.time >= begin).length +
        " 条。"
      : "");
  return {
    rows,
    previous,
    today,
    tracked,
    yesterday,
    pending,
    priority,
    active,
    top,
    devices,
    brief,
    tip,
    delta,
  };
}
export function operationalState(m, thinking, resolved) {
  if (thinking) return "分析中";
  if (m.active.some((a) => a.level >= 4)) return "危机响应";
  if (resolved) return "危机解除";
  if (m.devices.offline.length) return "设备离线";
  if (m.active.some((a) => a.level >= 3)) return "高危预警";
  if (m.devices.collecting.length) return "正在采集";
  if (m.priority.some((g) => g.tags.length || g.active.length))
    return "风险关注";
  return "正常监测";
}
export function detectNotice(old, current, now, muted = {}) {
  if (!old) return null;
  const was = new Map(old.active.map((a) => [a.id, a.level]));
  const fresh = current.active.filter((a) => a.level > (was.get(a.id) || 0));
  const next = fresh.find(
    (a) =>
      a.level >= 3 &&
      (now - (muted[a.key]?.at || 0) > 600000 ||
        a.level > (muted[a.key]?.level || 0)),
  );
  if (next)
    return {
      type: "risk",
      key: next.key,
      id: next.id,
      level: next.level,
      title: levels[next.level],
      message: next.key + " · " + next.rule,
    };
  if (
    old.active.some((a) => a.level === 4) &&
    !current.active.some((a) => a.level === 4)
  )
    return {
      type: "clear",
      title: "危机解除",
      message:
        "红色预警已全部解除。仍有 " +
        current.pending.length +
        " 张工单待办，建议核查闭环记录。",
    };
  const offline = current.devices.offline.filter(
    (x) => !old.devices.offline.some((a) => a.id === x.id),
  );
  if (offline.length)
    return {
      type: "device",
      title: "设备心跳异常",
      message:
        offline.map((m) => m.name).join("、") +
        " 已连续三个心跳周期未上报，请检查网络和采集服务。",
    };
  const rising = current.priority.find(
    (g) =>
      g.tags.includes("10 分钟突增") &&
      !old.priority.some(
        (a) => a.key === g.key && a.tags.includes("10 分钟突增"),
      ) &&
      now - (muted[g.key]?.at || 0) > 600000,
  );
  if (rising)
    return {
      type: "risk",
      key: rising.key,
      level: 2,
      title: "短时突增",
      message: rising.key + " · 10 分钟内 " + rising.ten + " 条负面",
    };
  return null;
}
function attribution(rows, prev, field) {
  const totals = new Map();
  for (const [samples, sign] of [
    [rows, 1],
    [prev, -1],
  ])
    for (const p of samples)
      totals.set(p[field], (totals.get(p[field]) || 0) + sign);
  const gain = [...totals]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])[0];
  return gain ? gain[0] + " +" + gain[1] : "无增加";
}
const norm = (s) => s.toLowerCase().replace(/[\s_-]/g, "");
export function classify(q) {
  if (/不要|取消|别发|不发|别改|无需/.test(q)) return "cancel";
  if (/飞书/.test(q)) return "feishu";
  if (/规则|阈值|门槛/.test(q)) return "rules";
  if (/立即采集|开始采集|下发采集|采集一轮/.test(q)) return "collect";
  if (/派发|派给|创建工单|转工单|派单|建单|分派/.test(q)) return "ticket";
  if (/待办|工单|安排的|闭环|跟进|处理了吗/.test(q)) return "work";
  if (/手机|设备|心跳|终端/.test(q)) return "device";
  if (/全屏|演示汇报/.test(q)) return "stage";
  if (/ppt|老板|管理层|幻灯片/i.test(q)) return "ppt";
  if (/作战室/.test(q)) return "war";
  if (/应对|回应|声明|公关|怎么回复/.test(q)) return "plan";
  if (/为什么|原因|增加|上升|突增|涨/.test(q)) return "why";
  if (/爆发|升温|预判|潜在|预测/.test(q)) return "risk";
  if (/需要处理|需要我处理|优先处理|值得注意|注意的/.test(q)) return "duty";
  if (/晨报|简报|汇报|日报|晚报/.test(q)) return "brief";
  if (/昨天.*(看过|关注|看了)|收藏|持续跟踪/.test(q)) return "watch";
  return "analysis";
}

export function investigate(question, ctx, scope) {
  const q = question.trim(),
    { data: d, now, mission: m, events } = ctx;
  const intent = classify(q);
  const model = [...new Set([...models, ...d.posts.map((p) => p.model)])]
    .sort((a, b) => b.length - a.length)
    .find((n) => norm(q).includes(norm(n)));
  const issue =
    issues.find((x) => q.includes(x)) || (/漏水/.test(q) ? "漏水" : "");
  const platform = platforms.find((x) => q.includes(x));
  const term = q.match(/[“「"]([^”」"]+)[”」"]/)?.[1];
  const hours = Number(q.match(/(\d+)\s*小时/)?.[1]);
  const days = Math.min(
    3650,
    hours / 24 ||
      Number(q.match(/(\d+)\s*天/)?.[1]) ||
      (/两周/.test(q) ? 14 : /月/.test(q) ? 30 : /24\s*小时/.test(q) ? 1 : 7),
  );
  const isToday = /今日|今天/.test(q),
    yesterday = /昨日|昨天/.test(q);
  const since = isToday
    ? midnight(now)
    : yesterday
      ? midnight(now) - day
      : now - days * day;
  const end = yesterday ? midnight(now) - 1 : now;
  const explicit = !!(model || issue || platform || term);
  const period = isToday || yesterday || /小时|近.*天|周|月/.test(q);
  const local = !explicit && !period && !!scope?.rows;
  const test = (p) =>
    (!model || p.model === model) &&
    (!issue || p.issue.includes(issue)) &&
    (!platform || p.platform === platform) &&
    (!term || p.text.includes(term));
  const pool = explicit
    ? d.posts.filter(test)
    : scope?.model
      ? d.posts.filter((p) => p.model === scope.model)
      : d.posts;
  let rows = local
    ? scope.rows
    : pool.filter((p) => p.time >= since && p.time <= end);
  let title = local
    ? scope.title
    : [
        model,
        platform,
        issue,
        term,
        isToday
          ? "今天"
          : yesterday
            ? "昨天"
            : hours
              ? "近 " + days * 24 + " 小时"
              : "近 " + days + " 天",
      ]
        .filter(Boolean)
        .join(" · ");
  const scoped = local || explicit || period;
  if (!model && /[a-z]\d{2,}/i.test(norm(q)))
    return {
      title: "机型未匹配",
      message: "没有找到该机型，请核对名称后再试。",
      rows: [],
      groups: [],
      orders: [],
      intent: "analysis",
    };
  const keys = new Set(rows.map(label));
  let groups = events.filter((g) => keys.has(g.key));
  const group =
    scope?.key && !explicit
      ? events.find((g) => g.key === scope.key)
      : groups.find((g) => g.active.length || g.today.length) || groups[0];
  let message = "",
    orders = [],
    action = null;
  const post = scope?.post && local ? scope.post : null;
  if (intent === "cancel")
    return {
      intent,
      title: "未执行操作",
      message: "已取消，没有提交任何请求。",
      rows: [],
      groups: [],
      orders: [],
    };
  if (intent === "duty") {
    title = "今日待决策";
    orders = m.pending;
    groups = m.priority;
    rows = m.today;
    message =
      "今天入库 " +
      rows.length +
      " 条，待确认预警 " +
      m.active.filter((a) => a.status === "待确认").length +
      " 条，未闭环工单 " +
      orders.length +
      " 张。" +
      m.tip +
      (m.devices.offline.length
        ? "另有 " + m.devices.offline.length + " 台设备需要检查。"
        : "");
  } else if (intent === "device" || intent === "collect") {
    const { offline, enabled, collecting } = m.devices;
    title = "采集设备";
    message = enabled.length
      ? "启用 " +
        enabled.length +
        " 台，正在采集 " +
        collecting.length +
        " 台。" +
        (offline.length
          ? offline
              .map(
                (x) =>
                  x.name +
                  " · " +
                  (x.beat ? "上次心跳 " + fmt(x.beat, true) : "尚无心跳"),
              )
              .join("；") + "。建议检查网络和采集服务。"
          : "设备心跳正常。")
      : "尚无启用中的采集设备。";
    if (collecting.length)
      message +=
        " " + collecting.map((x) => x.name + " · " + x.task).join("、");
    if (d.collectNow) message += " 已下发一条采集指令，等待设备确认。";
    rows = [];
    groups = [];
    if (intent === "collect") {
      const keyword = d.keywords.find((k) => k.enabled && q.includes(k.text));
      if (keyword || /整轮|一轮|全部/.test(q))
        action = {
          op: "collectNow",
          value: keyword?.text || "__ROUND__",
          description:
            "下发采集任务 · " +
            (keyword?.text || "全部启用关键词") +
            "。将替换尚未领取的指令，等待设备响应。",
        };
      else message += "请指定已启用的关键词，或输入“立即采集整轮”。";
    }
  } else if (intent === "work") {
    title = yesterday ? "昨天有过操作的工单" : "工单进展";
    orders = d.orders.filter(
      (t) =>
        (!model || t.key.includes(model)) &&
        (!issue || t.key.includes(issue)) &&
        (!yesterday ||
          [t, ...(t.history || [])].some(
            (h) => (h.at ?? h.time) >= since && (h.at ?? h.time) <= end,
          )) &&
        (!/待办|没处理|未完成/.test(q) || t.step < 3),
    );
    const waiting = orders.filter((t) => t.step < 3);
    message =
      "匹配 " +
      orders.length +
      " 张，已闭环 " +
      (orders.length - waiting.length) +
      " 张，待办 " +
      waiting.length +
      " 张。" +
      (waiting[0]
        ? "建议联系 " + waiting[0].person + " 跟进 " + waiting[0].key + "。"
        : "");
    const orderKeys = new Set(orders.map((x) => x.key));
    rows = d.posts.filter((p) => orderKeys.has(label(p)));
    groups = [];
  } else if (intent === "why") {
    const start = isToday ? midnight(now) : period ? since : now - day;
    const previousStart = isToday ? start - day : start - (end - start);
    const previousEnd = isToday ? now - day : start - 1;
    const chosen =
      !explicit && scope?.key
        ? pool.filter((p) => label(p) === scope.key)
        : local
          ? pool.filter((p) => keys.has(label(p)))
          : pool;
    const before = chosen.filter(
      (p) => p.time >= previousStart && p.time <= previousEnd,
    );
    rows = chosen.filter((p) => p.time >= start && p.time <= end);
    const bad = neg(rows),
      prior = neg(before);
    title =
      (model || scope?.model || "") +
      " " +
      (isToday ? "今天与昨天同时段" : "等长时段对比");
    message =
      fmt(start) +
      " 至 " +
      fmt(end) +
      " 负面 " +
      bad.length +
      " 条，前期 " +
      prior.length +
      " 条。" +
      (!before.length || !rows.length
        ? "两期样本不足，不能判断增幅。"
        : (bad.length > prior.length
            ? "增加 " + (bad.length - prior.length) + " 条。"
            : "整体未增加。") +
          "增量最大的平台、机型和问题分别为 " +
          ["platform", "model", "issue"]
            .map((k) => attribution(bad, prior, k))
            .join("、") +
          "。三个维度有重叠，不能据此推断成因。");
    return { title, message, rows, intent, groups: [], orders, prior, before };
  } else if (intent === "watch") {
    title = "关注回访";
    groups = yesterday ? m.yesterday : m.tracked;
    rows = groups.flatMap((g) => g.list.filter((p) => p.time >= midnight(now)));
    message =
      "当前浏览器记录了 " +
      groups.length +
      " 个关注事件，今天相关入库" +
      describe(rows) +
      "。";
  } else if (intent === "risk") {
    title = "升温线索 · 当前";
    groups = (explicit || local ? groups : m.priority).filter(
      (g) => g.tags.length || g.trend === "升温",
    );
    rows = groups.flatMap((g) => g.today);
    message = groups.length
      ? "发现 " +
        groups.length +
        " 个需复核的信号。按预警、突增、跨平台和近期负面排序，不能据此断定将发生危机。"
      : "目前没有符合条件的升温信号。";
  } else if (intent === "rules") {
    title = "风险规则预览";
    rows = [];
    groups = [];
    const fans = q.match(
      /粉丝(?:数|阈值|门槛|规则|量)*\s*(?:改为|改成|设为|调整为|到|为|设成)?\s*(\d+)\s*(万)?/,
    );
    const n = fans ? Number(fans[1]) * (fans[2] ? 10000 : 1) : 0;
    message =
      "现有大号粉丝阈值 " +
      d.rules.fans +
      "，规则" +
      (d.rules.big ? "已启用" : "未启用") +
      "。";
    if (n > 0 && n <= 1e10 && n !== d.rules.fans)
      action = {
        op: "fansThreshold",
        value: { from: d.rules.fans, to: n },
        description:
          "仅修改大号粉丝阈值 " +
          d.rules.fans +
          " → " +
          n +
          "。保留其余规则及开关。",
      };
    else message += "可输入“粉丝阈值改为 20 万”。其余规则请进入规则配置。";
  } else if (["plan", "ticket", "war"].includes(intent)) {
    const target = scoped ? group : m.top;
    rows = target?.list || [];
    groups = target ? [target] : [];
    title = target?.key || "请先选择事件";
    if (!target) message = "没有匹配事件。请在事件详情中向零提问。";
    else if (intent === "plan")
      message =
        "第一步，复核 " +
        target.key +
        " 的原帖、时间和独立作者，排除重复转述。第二步，由客服核对机型和使用场景，研发核查能否复现。第三步，30 分钟后复查新增反馈。\n回复草稿｜您好，我们已关注到有关" +
        target.list[0].issue +
        "的反馈，正在核实。请通过官方客服渠道提供机型和具体使用场景，我们会跟进处理。";
    else
      message =
        "当前未解除预警 " +
        target.active.length +
        " 条，近一小时负面 " +
        target.last +
        " 条。" +
        (intent === "ticket"
          ? "请核对事件、负责人和处置步骤后提交。"
          : "可进入作战室追踪。");
  } else if (!scoped) {
    title = "值班简报 · 近 24 小时";
    message = m.brief;
    rows = m.rows;
    groups = m.priority;
  } else {
    const top = by(neg(rows), "issue")[0];
    message =
      "匹配" +
      describe(rows) +
      "。" +
      (top
        ? "最集中的负面问题为" + top.name + "，共 " + top.bad + " 条。"
        : "");
    if (post && group)
      message =
        "这条原帖为" +
        post.tone +
        "，互动 " +
        (post.likes + post.comments + post.shares + post.saves) +
        " 次。" +
        (group.active.length
          ? "同事件最高为" +
            levels[Math.max(...group.active.map((a) => a.level))] +
            "。"
          : "同事件暂无未解除预警。") +
        "近一小时同事件负面 " +
        group.last +
        " 条，前一小时 " +
        group.prior +
        " 条。建议先核实原帖，再判断是否升级。";
    else if (group && rows.length)
      message += "建议优先复核" + group.key + "的证据。";
    if (!post && model) {
      const older = pool.filter(
        (p) => p.time >= since - (end - since) - 1 && p.time < since,
      );
      message += older.length
        ? " 前一等长时段负面 " + neg(older).length + " 条。"
        : " 前一时段缺少对照样本。";
    }
  }
  if (intent === "feishu") {
    const value = {
      at: now,
      total: rows.length,
      negative: neg(rows).length,
      pending: m.pending.length,
      active: m.active.length,
    };
    action = {
      op: "briefPush",
      value,
      description: "发送给原站已配置的飞书群机器人，仅包含以下统计。",
    };
  }
  return {
    title,
    message,
    rows,
    groups,
    orders,
    action,
    intent,
    post,
    model: model || scope?.model,
  };
}
