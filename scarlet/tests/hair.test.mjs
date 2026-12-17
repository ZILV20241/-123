import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHair, advanceHair } from "../src/hair.js";

test("Hair springs keep roots anchored, preserve length and move the tips independently", () => {
  const locks = makeHair();
  const metrics = locks.map(({ chain }) => ({
    root: [chain[0].x, chain[0].y],
    min: Infinity,
    max: -Infinity,
  }));
  let error = 0;
  for (let frame = 0; frame < 90 * 12; frame++) {
    advanceHair(locks, frame / 90, 1 / 90);
    locks.forEach(({ chain }, index) => {
      const metric = metrics[index];
      const tip = chain.at(-1);
      metric.min = Math.min(metric.min, tip.x);
      metric.max = Math.max(metric.max, tip.x);
      assert.equal(chain[0].x, metric.root[0]);
      assert.equal(chain[0].y, metric.root[1]);
      for (let j = 1; j < chain.length; j++) {
        const a = chain[j - 1],
          b = chain[j];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        error = Math.max(error, Math.abs(length - Math.hypot(b.dx, b.dy)));
      }
    });
  }
  assert.ok(error < 1e-8);
  const travel = metrics.map((m) => m.max - m.min);
  assert.ok(travel.every((dx) => dx > 8));
  assert.ok(Math.max(...travel) > 80);
  assert.ok(Math.min(...travel) < 35);
});
