import { day, aggregate, levels } from "./domain.js";
export const neg = (rows) => rows.filter((p) => p.tone === "负向");
export const recent = (rows, now, n = 1) =>
  rows.filter((p) => p.time > now - day * n && p.time <= now);
export const score = (rows) =>
  rows.length ? Math.round(100 - (neg(rows).length * 100) / rows.length) : "—";
export const delta = (n, prev) =>
  prev
    ? (n - prev > 0 ? "+" : "") + (((n - prev) * 100) / prev).toFixed(1) + "%"
    : n
      ? "新增"
      : "—";
export function by(rows, key) {
  const map = new Map();
  for (const p of rows) {
    const name = p[key];
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(p);
  }
  return Array.from(map, ([name, list]) => ({
    name,
    list,
    bad: neg(list).length,
  })).sort((a, b) => b.bad - a.bad || b.list.length - a.list.length);
}
export function summary(d, now) {
  const current = recent(d.posts, now),
    last = recent(d.posts, now - day),
    bad = neg(current);
  const top = aggregate(bad)[0],
    active = d.alerts.filter((a) => a.status !== "已解除"),
    pending = d.orders.filter((o) => o.step !== 3);
  const delays = d.alerts
    .filter((a) => a.responded)
    .map((a) => Math.max(0, a.responded - a.time));
  const level = Math.max(0, ...active.map((a) => a.level)),
    older = neg(last).length;
  const contentText =
    "近 24 小时共 " +
    current.length +
    " 条，负面 " +
    bad.length +
    " 条。" +
    (older
      ? "负面条数较前一日同期变化 " + delta(bad.length, older) + "。"
      : "前一日同期无负面记录。") +
    (top
      ? "重点关注 " +
        top.key +
        "，共 " +
        top.neg +
        " 条负面，来自 " +
        new Set(top.list.map((p) => p.platform)).size +
        " 个平台。"
      : "");
  const text =
    contentText +
    (active.length
      ? "有 " +
        active.length +
        " 条预警尚未解除，最高等级为" +
        levels[level] +
        "。"
      : "暂无待处置预警。");
  return {
    text,
    contentText,
    level,
    current,
    bad,
    top,
    active,
    pending,
    older,
    response: delays.length
      ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length / 60000) +
        " 分"
      : "—",
    overdue: pending.filter((o) => o.deadline < now),
  };
}
export function brief(d, now, name) {
  const s = summary(d, now);
  return {
    name,
    time: now,
    text: s.contentText + "（按入库时间回算）",
    ids: s.current.map((p) => p.id),
  };
}
