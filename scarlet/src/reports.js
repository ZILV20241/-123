import { zipSync, strToU8 } from "fflate";
import { fmt } from "./domain";
const xml = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const base = "http://schemas.openxmlformats.org/";
function office(files, types, entry) {
  files["[Content_Types].xml"] =
    '<Types xmlns="' +
    base +
    'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    Object.entries(types)
      .map(
        ([path, type]) =>
          '<Override PartName="/' +
          path +
          '" ContentType="application/vnd.openxmlformats-officedocument.' +
          type +
          '+xml"/>',
      )
      .join("") +
    "</Types>";
  files["_rels/.rels"] = relations([entry], "officeDocument");
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([k, v]) => [k, strToU8(header + v)]),
    ),
  );
}
function relations(paths, type) {
  return (
    '<Relationships xmlns="' +
    base +
    'package/2006/relationships">' +
    paths
      .map(
        (file, i) =>
          '<Relationship Id="rId' +
          (i + 1) +
          '" Type="' +
          base +
          "officeDocument/2006/relationships/" +
          type +
          '" Target="' +
          file +
          '"/>',
      )
      .join("") +
    "</Relationships>"
  );
}
export function word(text) {
  const doc =
    '<w:document xmlns:w="' +
    base +
    'wordprocessingml/2006/main"><w:body>' +
    text
      .split("\n")
      .map(
        (s, i) =>
          '<w:p><w:pPr><w:spacing w:after="140"/></w:pPr><w:r><w:rPr><w:rFonts w:eastAsia="微软雅黑"/>' +
          (i === 0
            ? '<w:b/><w:color w:val="C31E38"/><w:sz w:val="36"/>'
            : '<w:sz w:val="22"/>') +
          '</w:rPr><w:t xml:space="preserve">' +
          xml(s) +
          "</w:t></w:r></w:p>",
      )
      .join("") +
    "</w:body></w:document>";
  return office(
    { "word/document.xml": doc },
    { "word/document.xml": "wordprocessingml.document.main" },
    "word/document.xml",
  );
}
export function excel(text, rows) {
  const ns = base + "spreadsheetml/2006/main";
  const sheets = [
    text.split("\n").map((s) => [s]),
    [
      [
        "发布时间",
        "入库时间",
        "机型",
        "问题",
        "平台",
        "情感",
        "作者",
        "点赞",
        "评论",
        "收藏",
        "内容",
        "原帖",
      ],
      ...rows.map((p) => [
        fmt(p.published || p.time, true),
        fmt(p.collected, true),
        p.model,
        p.issue,
        p.platform,
        p.tone,
        p.author,
        p.likes,
        p.comments ?? "",
        p.saves ?? "",
        p.text,
        p.url,
      ]),
    ],
  ];
  const paths = ["worksheets/sheet1.xml", "worksheets/sheet2.xml"];
  const files = {
    "xl/workbook.xml":
      '<workbook xmlns="' +
      ns +
      '" xmlns:r="' +
      base +
      'officeDocument/2006/relationships"><sheets><sheet name="简报" sheetId="1" r:id="rId1"/><sheet name="内容" sheetId="2" r:id="rId2"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": relations(paths, "worksheet"),
  };
  const types = { "xl/workbook.xml": "spreadsheetml.sheet.main" };
  sheets.forEach((sheet, i) => {
    const key = "xl/" + paths[i];
    types[key] = "spreadsheetml.worksheet";
    files[key] =
      '<worksheet xmlns="' +
      ns +
      '"><cols>' +
      sheet[0]
        .map(
          (_, j) =>
            '<col min="' +
            (j + 1) +
            '" max="' +
            (j + 1) +
            '" width="' +
            (i ? (j > 8 ? 60 : 22) : 95) +
            '" customWidth="1"/>',
        )
        .join("") +
      "</cols><sheetData>" +
      sheet
        .map(
          (row) =>
            "<row>" +
            row
              .map((v) =>
                typeof v === "number"
                  ? "<c><v>" + v + "</v></c>"
                  : '<c t="inlineStr"><is><t>' + xml(v) + "</t></is></c>",
              )
              .join("") +
            "</row>",
        )
        .join("") +
      "</sheetData></worksheet>";
  });
  return office(files, types, "xl/workbook.xml");
}
async function pdf(text) {
  const { PDFDocument } = await import("pdf-lib"),
    doc = await PDFDocument.create();
  const c = document.createElement("canvas");
  c.width = 1240;
  c.height = 1754;
  const x = c.getContext("2d");
  function page() {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 1240, 1754);
    x.fillStyle = "#c41b35";
    x.fillRect(0, 0, 1240, 18);
    x.font = "bold 26px sans-serif";
    x.fillText("STONE RADAR      /      数研", 96, 105);
  }
  async function save() {
    const img = await doc.embedPng(c.toDataURL());
    doc.addPage([595, 842]).drawImage(img, { width: 595, height: 842 });
  }
  page();
  let y = 210;
  for (const [i, row] of text.split("\n").entries()) {
    x.fillStyle = "#1b1d25";
    x.font = i ? "30px sans-serif" : "bold 52px sans-serif";
    let line = "";
    for (const char of row) {
      if (x.measureText(line + char).width > 1040) {
        x.fillText(line, 96, y);
        y += 48;
        line = "";
      }
      line += char;
    }
    x.fillText(line, 96, y);
    y += i ? 60 : 95;
    if (y > 1580) {
      await save();
      page();
      y = 190;
    }
  }
  await save();
  return doc.save();
}
export async function generate(type, text, list) {
  const bytes =
    type === "pdf"
      ? await pdf(text)
      : type === "docx"
        ? word(text)
        : excel(text, list);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], { type: "application/octet-stream" }),
  );
  a.download = "数研监测报告-" + Date.now() + "." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
