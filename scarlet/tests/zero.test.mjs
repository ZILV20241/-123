import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mission,
  operationalState,
  detectNotice,
  investigate,
} from "../src/intel.js";
import { risks } from "../src/analysis.js";
import { day, hour, label } from "../src/domain.js";
import { defaults } from "../../lib/core.js";

const now = Date.parse("2026-03-01T08:30:00+08:00");
const base = {
  model: "P20 Max",
  issue: "基站漏水",
  platform: "抖音",
  text: "漏水",
  tone: "负向",
  time: now - 60000,
  likes: 4,
  comments: 3,
  shares: 1,
  saves: 0,
};
const key = label(base);
const rows = [0, 1, 2, 3, 4].map((i) => ({
  ...base,
  id: "p" + i,
  time: base.time - 1000 * i,
}));
rows.push(
  { ...rows[0], id: "older", time: now - day - hour },
  { ...rows[1], id: "old2", time: now - day + hour },
  { ...rows[1], id: "other", model: "P30", tone: "正向" },
);
function fixture(override = {}) {
  const data = {
    posts: rows,
    orders: [
      { key, person: "甲", step: 1, history: [{ at: now - day }], time: now },
    ],
    alerts: [],
    devices: [],
    keywords: [],
    rules: defaults,
    ...override,
  };
  const events = risks(data, now);
  return {
    data,
    events,
    now,
    mission: mission(data, events, now, [], [{ at: now - day, key }]),
  };
}
test("ZERO uses the selected post, model, same-time comparison and previous shift", () => {
  const ctx = fixture();
  const post = investigate("这条严重吗", ctx, {
    title: key,
    rows: [rows[0]],
    key,
    post: rows[0],
  });
  assert.match(post.message, /互动 8 次/);
  assert.deepEqual(post.rows, [rows[0]]);
  assert.equal(investigate("看看P20Max最近怎么样", ctx).rows.length, 7);
  assert.equal(investigate("为什么今天负面增加", ctx).before.length, 1);
  assert.equal(investigate("昨天的工单处理了吗", ctx).orders.length, 1);
  assert.equal(investigate("昨天关注的事件", ctx).groups[0].key, key);
  assert.equal(investigate("哪些问题可能爆发", ctx).groups[0].key, key);
  assert.equal(
    investigate("派发工单", ctx, { title: "空", rows: [] }).groups.length,
    0,
  );
  assert.equal(investigate("不要发送飞书", ctx).action, undefined);
  assert.equal(investigate("生成管理层PPT", ctx).intent, "ppt");
  assert.deepEqual(investigate("粉丝阈值改为20万", ctx).action.value, {
    from: defaults.fans,
    to: 200000,
  });
  assert.equal(investigate("立即采集", ctx).action, null);
  assert.equal(investigate("立即采集整轮", ctx).action.value, "__ROUND__");
  assert.equal(investigate("大号风险规则", ctx).action, null);
});
test("ZERO handles alert escalation, deduplication, recovery and missed heartbeats", () => {
  const a = fixture().mission;
  const b = fixture({
    alerts: [{ key, id: 1, level: 3, time: now, status: "待确认" }],
  }).mission;
  const c = fixture({
    alerts: [{ key, id: 1, level: 4, time: now, status: "待确认" }],
  }).mission;
  const muted = { [key]: { at: now - 5000, level: 3 } };
  assert.equal(detectNotice(null, b, now), null);
  assert.equal(detectNotice(a, b, now).level, 3);
  assert.equal(detectNotice(a, b, now, muted), null);
  assert.equal(detectNotice(b, c, now, muted).level, 4);
  assert.equal(detectNotice(c, a, now).type, "clear");
  assert.equal(operationalState(c, false, false), "危机响应");
  const phone = {
    id: 1,
    name: "测试终端",
    active: 1,
    beat: now - hour,
    frequency: 120,
    task: "采集中",
  };
  const offline = fixture({ devices: [phone] }).mission;
  assert.equal(detectNotice(a, offline, now).type, "device");
  assert.equal(operationalState(offline, false, false), "设备离线");
  assert.equal(
    operationalState(
      fixture({ devices: [{ ...phone, beat: now }] }).mission,
      false,
      false,
    ),
    "正在采集",
  );
});
