import { day, hour, label, fmt, pct } from "./domain.js";
import { by, neg, delta } from "./insights.js";

const patterns = [
  ["愤怒", /气死|气炸|愤怒|火大|垃圾|太离谱/],
  ["失望", /失望|后悔|踩雷|避雷|不满意/],
  ["焦虑", /担心|害怕|焦虑|着急|危险/],
  ["吐槽", /吐槽|无语|服了|笑死|离谱/],
  ["质疑", /真的吗|难道|吗[?？]|凭什么|居然|为什么/],
  ["维权诉求", /维权|投诉|索赔|起诉|12315/],
  ["购买犹豫", /值得买|怎么选|能买吗|纠结|入手吗/],
  ["好评", /很满意|好用|不错|很棒|省心|真香|干净了/],
  ["推荐意愿", /强烈推荐|推荐入手|安利|值得入手|会回购/],
  ["退款意愿", /退款|退货|退钱|退掉|想退/],
];
export const feelings = patterns.map(([name]) => name);
export function emotions(p) {
  const text = p.text.replace(
    /不(想|会|用|打算)?(退款|退货|回购|投诉|推荐|好用|担心|建议入手)|没有(失望|后悔)/g,
    "",
  );
  return patterns.flatMap(([name, re]) => {
    const hit = text.match(re);
    return hit ? [{ name, evidence: hit[0] }] : [];
  });
}
const clean = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
export function duplicateGroups(rows) {
  const exact = new Map(),
    links = new Map(),
    groups = [],
    buckets = new Map();
  for (const p of rows) {
    const t = clean(p.text).slice(0, 2000),
      url = p.kind === "评论" ? null : p.url?.split("#")[0];
    let g = (url && links.get(url)) || (t.length >= 8 && exact.get(t));
    const key = p.model + "·" + p.issue + ":" + t.slice(0, 5);
    if (!g && t.length >= 24) {
      const set = new Set(
        Array.from({ length: t.length - 2 }, (_, i) => t.slice(i, i + 3)),
      );
      const choices = buckets.get(key) || [];
      for (const c of choices) {
        let count = 0;
        for (const x of set) if (c.set.has(x)) count++;
        if (count / (c.set.size + set.size - count) >= 0.82) {
          g = c.group;
          g.similar = true;
          break;
        }
      }
      if (!g && choices.length < 20) {
        g = { list: [] };
        groups.push(g);
        choices.push({ set, group: g });
        buckets.set(key, choices);
      }
    }
    if (!g) {
      g = { list: [] };
      groups.push(g);
    }
    g.list.push(p);
    if (t.length >= 8) exact.set(t, g);
    if (url) links.set(url, g);
  }
  return groups;
}
export const engagement = (p) =>
  p.likes + (p.saves || 0) + (p.comments || 0) + (p.shares || 0);
export function risks(d, now) {
  const groups = new Map();
  for (const p of d.posts) {
    if (p.time > now) continue;
    const key = label(p);
    if (!groups.has(key))
      groups.set(key, {
        key,
        list: [],
        bad: [],
        tags: [],
        alerts: [],
        orders: [],
      });
    const g = groups.get(key);
    g.list.push(p);
    if (p.tone === "负向") g.bad.push(p);
  }
  for (const [k, src] of [
    ["alerts", d.alerts],
    ["orders", d.orders],
  ])
    for (const a of src) groups.get(a.key)?.[k].push(a);
  for (const g of groups.values()) {
    const since = (a, b = 0) =>
      g.bad.filter((p) => p.time > now - a && p.time <= now - b);
    const last = since(hour),
      prior = since(2 * hour, hour),
      today = since(day);
    const ten = since(600000),
      baseline = since(7 * day, 600000).length / 1007;
    const open = g.alerts.filter((a) => a.status !== "已解除");
    if (ten.length >= Math.max(3, Math.ceil(baseline * 3)))
      g.tags.push("10 分钟突增");
    if (new Set(today.map((p) => p.platform)).size > 1)
      g.tags.push("跨平台讨论");
    if (today.some((p) => p.followers >= d.rules.fans)) g.tags.push("大号负面");
    if (
      g.bad.some(
        (p) =>
          p.jump?.at >= now - hour &&
          (p.jump.likes >= 500 || p.jump.comments >= 50),
      )
    )
      g.tags.push("互动跃升");
    if (
      g.orders.some((o) => o.step === 3 && today.some((p) => p.time > o.time))
    )
      g.tags.push("闭环后复现");
    const urgent = open.reduce((max, a) => Math.max(max, a.level), 0);
    g.level = Math.max(urgent, g.tags.length ? 2 : today.length ? 1 : 0);
    g.active = open;
    g.today = today;
    g.last = last.length;
    g.prior = prior.length;
    g.trend =
      last.length + prior.length < 4
        ? "样本不足"
        : last.length >= prior.length * 1.5 && last.length > prior.length
          ? "升温"
          : last.length < prior.length * 0.67
            ? "降温"
            : "平稳";
    const earlier = since(3 * hour, 2 * hour).length;
    if (
      last.length + prior.length + earlier >= 12 &&
      g.list.at(-1).time <= now - 3 * hour
    )
      g.forecast = Math.round(
        last.length * 0.5 + prior.length * 0.3 + earlier * 0.2,
      );
    g.change = delta(g.last, g.prior);
    g.baseline = baseline;
    g.ten = ten.length;
  }
  return Array.from(groups.values()).sort(
    (a, b) =>
      b.level - a.level ||
      b.tags.length - a.tags.length ||
      b.last - a.last ||
      b.today.length - a.today.length ||
      b.list.length - a.list.length,
  );
}
export const roles = [
  "舆情分析师",
  "产品分析师",
  "公关顾问",
  "客服助手",
  "数据分析师",
  "管理层助理",
  "风险分析师",
];
export const tasks = [
  "提炼关键事件和证据，区分事实与推断",
  "归纳问题场景，给出研发复现和验证步骤",
  "拟写谨慎的对外声明和待核实事项",
  "给出私信回复草稿，不承诺赔偿",
  "比较平台差异与样本偏差，说明统计窗口",
  "输出三点管理层摘要、责任建议和下一步",
  "分析趋势与风险，不推断未经证实的传播关系",
];
export const periods = [
  "晨报",
  "晚报",
  "周报",
  "月报",
  "产品质量",
  "重大事件",
  "年度总结",
  "工作交接",
];
export function period(n, now) {
  const offset = 8 * hour,
    mid = Math.floor((now + offset) / day) * day - offset;
  if (n === 0 || n === 1) {
    let end = mid + (n ? 18 : 8) * hour;
    if (end > now) end -= day;
    return [end - day, end];
  }
  const local = new Date(now + offset);
  if (n === 3)
    return [
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset,
      now,
    ];
  if (n === 6) return [Date.UTC(local.getUTCFullYear(), 0, 1) - offset, now];
  return [now - ([0, 0, 7, 0, 30, 7, 0, 1][n] || 7) * day, now];
}
export function report(rows, d, title, start, end, now) {
  const bad = neg(rows),
    top = by(bad, "issue").slice(0, 5),
    keys = new Set(rows.map(label));
  const pending = d.orders.filter((o) => o.step !== 3 && keys.has(o.key)),
    active = d.alerts.filter((a) => a.status !== "已解除" && keys.has(a.key));
  return [
    title,
    fmt(start, true) + " — " + fmt(end, true) + "   北京时间 · 按入库统计",
    "共 " +
      rows.length +
      " 条，负面 " +
      bad.length +
      " 条，占比 " +
      pct(bad.length, rows.length) +
      "。",
    ...by(rows, "platform").map(
      (g) => g.name + " " + g.list.length + " 条 · 负面 " + g.bad + " 条",
    ),
    "重点问题",
    ...top.map(
      (g, i) =>
        i +
        1 +
        ". " +
        g.name +
        " · " +
        g.bad +
        " 条 · " +
        new Set(g.list.map((p) => p.author).filter((a) => a !== "未识别"))
          .size +
        " 个可识别昵称",
    ),
    "关联处置现状 · " + fmt(now, true),
    "未解除预警 " +
      active.length +
      " 条，待完成工单 " +
      pending.length +
      " 张。",
    ...pending
      .slice(0, 6)
      .map((t) => t.key + " · " + t.dept + " / " + t.person + " · " + t.status),
    "复核建议",
    top.length
      ? "优先核对「" +
        top[0].name +
        "」相关原帖，确认机型、使用环境与复现条件。"
      : "本时段暂无负面样本。",
    "统计描述已采集内容，不代表产品故障率。",
  ].join("\n");
}

// 64 horizontal gradients, excluding flat or transparent placeholders.
export function coverSignature(pixels) {
  const luminance = [];
  for (let i = 0; i < 9 * 8 * 4; i += 4) {
    if (pixels[i + 3] < 128) return null;
    luminance.push(
      0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2],
    );
  }
  if (Math.max(...luminance) - Math.min(...luminance) < 36) return null;
  const hash = luminance.flatMap((v, i) =>
    i % 9 === 8 ? [] : [v > luminance[i + 1]],
  );
  const bits = hash.filter(Boolean).length;
  return bits < 5 || bits > 59 ? null : hash;
}
export function matchCovers(entries) {
  const groups = [];
  for (const { row, hash } of entries) {
    const similar = groups.find(
      (g) => g.hash.reduce((d, x, i) => d + Number(x !== hash[i]), 0) <= 5,
    );
    if (similar) similar.rows.push(row);
    else groups.push({ hash, rows: [row] });
  }
  return groups.filter((g) => g.rows.length > 1).map((g) => g.rows);
}
