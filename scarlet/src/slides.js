import pptxgen from "pptxgenjs";
import { by, neg } from "./insights.js";
import { pct, fmt } from "./domain.js";
export async function slides(title, rows, body, logo) {
  const deck = new pptxgen();
  deck.layout = "LAYOUT_WIDE";
  deck.author = "数研";
  deck.title = title;
  function page(heading) {
    const s = deck.addSlide();
    s.background = { color: "0B0D13" };
    s.addText(
      "ZERO    /    BRAND INTELLIGENCE                                      " +
        title,
      {
        x: 0.65,
        y: 0.34,
        w: 11,
        h: 0.38,
        color: "FC475F",
        fontSize: 12,
        bold: true,
      },
    );
    if (logo) s.addImage({ data: logo, x: 12, y: 0.25, w: 0.62, h: 0.62 });
    s.addText(heading, {
      x: 0.62,
      y: 1,
      w: 12,
      h: 0.7,
      color: "FFFFFF",
      fontSize: 30,
      bold: true,
      fit: "shrink",
    });
    s.addText(
      "STONE RADAR     /     " +
        fmt(Date.now(), true) +
        "     /     样本统计，仅供内部研判",
      { x: 0.62, y: 6.9, w: 12, h: 0.3, fontSize: 11, color: "949DAF" },
    );
    return s;
  }
  const first = page("监测概览");
  const bad = neg(rows);
  [
    ["总声量", String(rows.length)],
    ["负面提及", String(bad.length)],
    ["负面占比", pct(bad.length, rows.length)],
  ].forEach(([k, v], i) => {
    first.addText(k, {
      x: 0.7 + i * 4,
      y: 2.7,
      w: 3.7,
      h: 0.4,
      fontSize: 18,
      color: "A2ACBF",
    });
    first.addText(v, {
      x: 0.7 + i * 4,
      y: 3.2,
      w: 3.7,
      h: 1,
      fontSize: 50,
      color: i === 2 ? "FF485E" : "FFFFFF",
      bold: true,
      fit: "shrink",
    });
  });
  for (const [key, name] of [
    ["model", "机型负面分布"],
    ["issue", "问题负面分布"],
  ]) {
    const s = page(name),
      groups = by(bad, key).slice(0, 6);
    if (groups.length)
      s.addChart(
        deck.ChartType.bar,
        [
          {
            name: "负面条数",
            labels: groups.map((g) => g.name),
            values: groups.map((g) => g.bad),
          },
        ],
        {
          x: 0.6,
          y: 2,
          w: 12,
          h: 4.45,
          chartColors: ["EE304D"],
          barDir: "bar",
          catAxisLabelColor: "FFFFFF",
          valAxisLabelColor: "BBC4D7",
          showValue: true,
          dataLabelColor: "FFFFFF",
          showLegend: false,
        },
      );
    else s.addText("暂无负面样本", { x: 0.7, y: 2, color: "FFFFFF" });
  }
  const s = page("处置与建议");
  s.addText(body.split("关联处置现状").at(-1).slice(0, 720), {
    x: 0.7,
    y: 1.9,
    w: 11.9,
    h: 4.6,
    color: "ECEFF6",
    fontSize: 19,
    fit: "shrink",
    valign: "top",
    breakLine: true,
  });
  await deck.writeFile({
    fileName: title.replace(/[\\/:*?"<>|]/g, "_") + ".pptx",
  });
}
