import { channels, levels as riskLevels } from "../../lib/core.js";
export {
  moods as tones,
  issues,
  H as hour,
  D as day,
  keyOf as label,
} from "../../lib/core.js";
import { D as day, H as hour, keyOf as label } from "../../lib/core.js";
export const platforms = Object.values(channels);
export const levels = ["跟踪中", ...riskLevels];
export const cn = (n) => n.toLocaleString("zh-CN");
export const fmt = (t, full = false) =>
  new Date(t + 8 * hour)
    .toISOString()
    .slice(full ? 0 : 5, 16)
    .replace("T", " ");
export const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + "%" : "—");
export function aggregate(posts) {
  const map = new Map();
  for (const p of posts) {
    const key = label(p);
    if (!map.has(key))
      map.set(key, {
        key,
        model: p.model,
        issue: p.issue,
        list: [],
        neg: 0,
        engagement: 0,
      });
    const g = map.get(key);
    g.list.push(p);
    g.neg += Number(p.tone === "负向");
    g.engagement += p.likes;
  }
  return [...map.values()].sort((a, b) => b.list.length - a.list.length);
}
export function matrix(posts, now) {
  const recent = posts.filter(
    (p) => p.tone === "负向" && p.time > now - 7 * day && p.time <= now,
  );
  const groups = aggregate(recent).sort((a, b) => b.neg - a.neg);
  const prev = aggregate(
    posts.filter(
      (p) =>
        p.tone === "负向" && p.time > now - 14 * day && p.time <= now - 7 * day,
    ),
  );
  return groups.map((g) => ({
    ...g,
    before: prev.find((x) => x.key === g.key)?.neg || 0,
  }));
}
