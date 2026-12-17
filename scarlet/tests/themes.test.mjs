import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewTheme, themeCounts } from "../../lib/review-theme.js";

test("content themes share the original AI, brand, keyword and mood precedence", () => {
  assert.equal(reviewTheme({ aiTheme: "配送体验", text: "退货" }), "配送体验");
  assert.equal(
    reviewTheme({ title: "石头漏水", text: "售后推诿" }),
    "售后差/客服问题",
  );
  assert.equal(
    reviewTheme({ text: "小米售后差。石头Ｐ２０渗水。" }),
    "漏水/漏污水",
  );
  assert.deepEqual(
    [0, 1, 2].map((mood) => reviewTheme({ mood })),
    ["正向体验", "中性讨论", "其他负面"],
  );
});

test("raw and normalized posts give identical ranked theme counts", () => {
  const rows = [{ aiTheme: "安装体验" }, { text: "噪声" }, { text: "异响" }];
  const expected = [
    ["异响/噪音", 2],
    ["安装体验", 1],
  ];
  assert.deepEqual(themeCounts(rows), expected);
  const normalized = rows.map((post) => ({ theme: reviewTheme(post) }));
  assert.deepEqual(
    themeCounts(normalized, (p) => p.theme),
    expected,
  );
  assert.deepEqual(themeCounts([]), []);
});
