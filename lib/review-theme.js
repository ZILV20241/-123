const reviewRules = [
  ["避雷/劝退", /避雷|踩雷|劝退|不推荐|别买|后悔|退货|翻车|别再买/],
  ["售后差/客服问题", /售后|客服|保修|投诉|维权|态度差|不理人|推诿|敷衍/],
  ["漏水/漏污水", /漏水|渗水|漏污水|污水|积水/],
  ["异响/噪音", /异响|噪音|噪声|太吵|声音大|嗒嗒|滋滋|嗡嗡/],
  ["故障/报错", /故障|报错|失灵|死机|无法|不能用|断连|掉线|不工作/],
  ["多次返修/修不好", /返修|维修.{0,6}(多次|几次|反复)|修不好|又坏了|反复坏/],
  ["干拖拖不干净", /拖不干净|扫不干净|清洁力|吸力|干拖|拖不净/],
  ["斑马纹/水痕", /斑马纹|水痕|水印|拖痕|水渍|划痕/],
  ["价保/退差价/降价", /价保|退差价|降价|差价|又便宜|降了.{0,4}元/],
  ["地板划伤/刮花", /划伤|刮花|磨损|刮坏/],
  ["宠物粪便/宠物尾巴", /猫屎|狗屎|猫砂|狗尿|拉屎|粪便|便便|尾巴|宠物/],
  ["避障/卡困", /避障|卡住|卡困|被困|撞墙|撞家具|撞到|缠绕|缠头发/],
  ["促销/转让", /到手|补贴|好价|优惠|券|转|出给|还有要的|还有需要|团购|自提/],
  ["正向体验", /好用|省心|满意|推荐|真香|惊喜|不错|干净|很强|优秀|给力|稳定/],
];
function brandScopedText(p) {
  const raw = ((p.title || "") + " " + (p.text || "")).normalize("NFKC");
  if (!/石头|P20|P30|G20|G30|G10|A20|扫地机|扫地机器人|洗地机/.test(raw))
    return raw;
  let active = false,
    kept = [];
  for (const part of raw
    .split(/[。！？!?；;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    if (/石头|P20|P30|G20|G30|G10|A20/.test(part)) active = true;
    else if (
      /海尔|美的|追觅|云鲸|科沃斯|小米|友望|树新风|添可|必胜|洗地机/.test(part)
    )
      active = false;
    if (active) kept.push(part);
  }
  return kept.join(" ") || raw;
}
export function reviewTheme(p) {
  if (p.aiTheme) return p.aiTheme;
  let txt = brandScopedText(p);
  for (const [name, re] of reviewRules) if (re.test(txt)) return name;
  if (p.mood === 2) return "其他负面";
  if (p.mood === 0) return "正向体验";
  return "中性讨论";
}

export function themeCounts(rows, getTheme = reviewTheme) {
  const counts = new Map();
  for (const row of rows) {
    const name = getTheme(row);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}
