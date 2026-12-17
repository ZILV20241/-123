// Classify before writing posts. Uncertain samples never count towards alerts.
export function noteIdentity(x) {
  if (x.parentId || !x.url) return null;
  const u = new URL(x.url);
  const match =
    x.platform === "xhs" && u.pathname.match(/^\/(?:explore|discovery\/item)\/([\da-f]{16,32})(?:\/|$)/i);
  if (match) return "xhs:" + match[1].toLowerCase();
  u.hash = "";
  return x.platform + ":" + u.href;
}

export function assess(x, now, hours) {
  if (x.parentId) return {};
  const earliest = hours
    ? now - hours * 3600000
    : Math.floor((now + 28800000) / 86400000) * 86400000 - 28800000;
  const stamp = Date.parse(x.publishedAt);
  if (x.keyword && stamp < earliest) return { reject: "超出回看时段" };
  const text = [...new Set([x.title, x.text].map((v) => v.normalize("NFKC").trim()))].join(" ");
  const complaint =
    /投诉|维权|欺诈|曝光|漏水|渗水|自燃|故障|失灵|拒绝|不兑现|未兑现|没兑现|退差价|退款|退货|返修|坏了|售后.{0,8}(差|拖|不|没)/.test(
      text,
    );
  const seller = /旗舰店|专营店|专卖店|好物社|好物家电|家电优选|经销商|门店|团购|代理商|渠道商|福利官/.test(
    x.author,
  );
  const selling =
    /员工内购|内购指标|团购价|找人拼单|代购|领券下单|限时捡漏|开团|参与团购|搬家出售|闲置出售|同城自提|多拍了几台|有人要吗|出石头/.test(
      text,
    );
  if ((seller || selling) && !complaint) return { reject: "明确推广或交易" };
  const stone = /石头|roborock/i.test(x.keyword || "");
  const brand = /石头|roborock/i.test(text);
  const product = /扫地机|扫拖|洗地机|基站|回充|拖布|[PGA]\s*\d{2}(?:S|\s*pro|\s*max|\s*ultra)/i.test(text);
  if (
    stone &&
    ((/玉石|石雕|奇石|翡翠|原石|石头摆件/.test(text) && !product) ||
      (!brand && /华为|荣耀|手机|相机|显卡|笔记本电脑/.test(text) && !/扫地机|扫拖|洗地机/.test(text)))
  )
    return { reject: "其他品类" };
  const reasons = [];
  if (stone && !(brand && (product || /售后|客服|[PGA]\d{2}/i.test(text)))) reasons.push("品牌或品类不确定");
  if (
    seller ||
    selling ||
    (!complaint &&
      new Set(text.match(/到手|补贴|优惠券?|折扣|国补|比价|自提|转让|转卖|出售|闲置/g)).size >= 2)
  )
    reasons.push("疑似推广或交易");
  if ((x.keyword && !x.publishedAt) || stamp > now + 60000 || x.timeUncertain) reasons.push("发布时间待确认");
  return reasons.length ? { review: reasons.join("、"), earliest } : {};
}
