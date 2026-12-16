// This exact preview is used for the webhook. No arbitrary text or user data.
export function briefMessage({ at, total, negative, pending, active }) {
  const date = new Date(at + 8 * 3600000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
  return [
    "舆镜 · 值班快报",
    date + " 北京时间",
    "选定样本 " + total + " 条，负面 " + negative + " 条",
    "全站未解除预警 " + active + " 条，待办工单 " + pending + " 张",
    "仅反映已采集内容，请在工作台复核。",
  ].join("\n");
}
