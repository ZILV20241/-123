import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { ingest, digest, processQueue, decideReview, platformPause, resumePlatform } from "../lib/gateway.js";

const sql = new DatabaseSync(":memory:");
for (const file of [
  "drizzle/0000_absent_squadron_sinister.sql",
  "scarlet/ops/changes.sql",
  "scarlet/ops/intake.sql",
  "scarlet/ops/intake.sql",
])
  sql.exec(readFileSync(file, "utf8"));
const db = {
  prepare(s) {
    return {
      bind(...a) {
        return {
          first: () => sql.prepare(s).get(...a),
          all: () => ({ results: sql.prepare(s).all(...a) }),
          run: () => ({ meta: sql.prepare(s).run(...a) }),
        };
      },
    };
  },
  batch(ops) {
    sql.exec("BEGIN");
    try {
      const result = ops.map((x) => x.run());
      sql.exec("COMMIT");
      return result;
    } catch (e) {
      sql.exec("ROLLBACK");
      throw e;
    }
  },
};
const token = crypto.randomUUID();
sql.prepare("INSERT INTO devices VALUES('dev','test',?,'x',0,60,1,'',0)").run(await digest(token));
const now = Date.now();
sql
  .prepare("INSERT INTO records VALUES('live:keywords',?)")
  .run(JSON.stringify([{ text: "石头科技", lookbackHours: 168 }]));
const note = (id, txt = "石头P20到手就漏水") => ({
  sourceId: "n" + id,
  clientKey: "k" + id,
  platform: "xhs",
  kind: "图文笔记",
  keyword: "石头科技",
  author: "张",
  title: txt,
  text: txt,
  publishedAt: new Date(now - 60000).toISOString(),
  url: "https://www.xiaohongshu.com/discovery/item/" + String(id).padStart(24, "0"),
});
const send = async (items, background) =>
  (
    await ingest(
      new Request("https://fixture.test/", {
        method: "POST",
        headers: { "x-api-key": token },
        body: JSON.stringify({ protocol: 2, deviceId: "dev", items }),
      }),
      db,
      {},
      background,
    )
  ).json();
let calls = 0;
globalThis.fetch = async () => {
  calls++;
  return new Response("", { status: 429, headers: { "retry-after": "600" } });
};
const a = note(1);
const mixed = await send([
  a,
  { ...a, sourceId: "alias", likes: 900, url: a.url + "?source=a" },
  note(3, "华为P20手机电池坏了"),
  note(4, "石头P20员工内购团购价"),
  note(5, "石头P20优惠券没有兑现，客服拒绝退款"),
  { ...note(6), url: "https://example.org/bad" },
  { ...note(7), publishedAt: undefined },
  { ...note(8), publishedAt: "2019-01-01T12:00:00Z" },
  note(9, "P20售后"),
  null,
]);
assert.deepEqual(
  mixed.results.map((x) => x.status),
  [
    "inserted",
    "duplicate",
    "rejected",
    "rejected",
    "inserted",
    "invalid",
    "review",
    "rejected",
    "review",
    "invalid",
  ],
);
assert.equal(mixed.inserted, 2);
assert.equal(JSON.parse(sql.prepare("select data from posts where id='xhs:n5'").get().data).mood, 2);
assert.equal(mixed.reviewing, 2);
assert.equal(sql.prepare("select count(*) n from posts").get().n, 2);
assert.equal(JSON.parse(sql.prepare("select data from posts where id='xhs:n1'").get().data).likes, 900);
assert.equal((await send([a])).duplicates, 1);
assert.equal(
  (await send([{ ...a, sourceId: "alt", url: a.url.replace("discovery/item", "explore") }])).duplicates,
  1,
);
assert.equal(calls, 0);
const [time, brand] = sql.prepare("select id from records where id glob 'review:*' order by rowid").all();
assert.equal((await decideReview(db, { key: time.id, approve: true })).status, 400);
assert.equal(
  (await decideReview(db, { key: time.id, approve: true, publishedAt: "2019-01-01T00:00:00Z" })).status,
  400,
);
assert.equal(
  (await decideReview(db, { key: time.id, approve: true, publishedAt: a.publishedAt })).status,
  200,
);
assert.equal(
  (await decideReview(db, { key: time.id, approve: true, publishedAt: a.publishedAt })).status,
  409,
);
assert.equal((await decideReview(db, { key: brand.id, approve: false })).status, 200);
assert.equal(sql.prepare("select count(*) n from records where id glob 'enrich:*'").get().n, 3);
await processQueue(db, {});
assert.equal(calls, 1);
let pause = await platformPause(db);
assert.ok(pause.until >= now + 600000);
assert.equal((await resumePlatform(db, pause.at)).status, 409);
await processQueue(db, {});
assert.equal(calls, 1);
sql.exec("delete from records where id='intake:platformPause'");
let release, work;
globalThis.fetch = async () => {
  await new Promise((resolve) => {
    release = resolve;
  });
  return new Response("", { status: 403 });
};
const result = await send([note(10)], (p) => (work = p));
assert.equal(result.inserted, 1);
await new Promise((r) => setImmediate(r));
assert.ok(release);
release();
await work;
pause = await platformPause(db);
assert.ok(pause.manual);
sql.exec("update records set data=json_set(data,'$.until',0) where id='intake:platformPause'");
assert.equal((await resumePlatform(db, pause.at)).status, 200);
assert.equal(await platformPause(db), null);
const plan = sql
  .prepare(
    "EXPLAIN QUERY PLAN SELECT data FROM posts WHERE json_extract(data,'$.noteKey')=? OR json_extract(data,'$.url')=? OR json_extract(data,'$.webUrl')=? LIMIT 1",
  )
  .all("a", "b", "c");
assert.ok(plan.every((r) => !r.detail.includes("SCAN posts")));
console.log("PASS mixed receipt, canonical URL, review, indexes, async acknowledgment, pause and resume");
// A slow summary must not undo interaction counts from a newer observation.
const { polishSummaries, repairCovers } = await import("../lib/gateway.js");
const getPost = () => JSON.parse(sql.prepare("SELECT data FROM posts WHERE id='xhs:n1'").get().data);
const stale = getPost();
await send([{ ...a, likes: 1500 }]);
globalThis.fetch = async () =>
  Response.json({
    choices: [
      {
        message: {
          content: JSON.stringify({ items: [{ index: 0, summary: "测试摘要", theme: "漏水", risk: 2 }] }),
        },
      },
    ],
  });
await polishSummaries([stale], db, { DEEPSEEK_API_KEY: "test", DEEPSEEK_MODEL: "fixture" });
assert.equal(getPost().likes, 1500);
assert.equal(getPost().aiTheme, "漏水");
globalThis.fetch = async () => new Response('{"likedCount":"1200","commentCount":"10"}');
await repairCovers([stale], db);
assert.equal(getPost().likes, 1500);
assert.equal(getPost().comments, 10);
assert.equal(getPost().aiTheme, "漏水");
console.log("PASS incremental counters survive asynchronous enrichment");

const { noteCover, stillImage, xhsLink } = await import("../lib/note-cover.js");
const video = {
  ...note(51),
  kind: "短视频",
  url: "https://www.xiaohongshu.com/explore/0123456789abcdef01234567",
};
const poster = "https://sns-webpic-qc.xhscdn.com/cover.jpg";
const clip = "https://sns-webpic-qc.xhscdn.com/clip.mp4";
const html =
  '<meta content="video.other" property="og:type"><video src="' + clip + '" poster="' + poster + '"></video>';
assert.equal(noteCover(html, "图文笔记", video.url).cover, poster);
assert.equal(noteCover(html, "图文笔记", video.url).video, true);
assert.equal(noteCover('<meta property="og:image" content="' + clip + '">', "短视频", video.url).cover, "");
assert.equal(noteCover('<video poster="https://example.org/s.jpg">', "短视频", video.url).cover, "");
assert.equal(noteCover('<img src="' + poster + '">', "短视频", video.url).cover, "");
assert.equal(xhsLink("https://www.xiaohongshu.com/goods/123"), "");
assert.equal(xhsLink("https://shop.xiaohongshu.com/product/123"), "");
const mix = await send([video, { ...note(52), url: "https://www.xiaohongshu.com/goods/123" }]);
assert.equal(mix.inserted, 1);
assert.equal(mix.results[1].status, "invalid");
const urls = [];
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
globalThis.fetch = async (url) => {
  urls.push(url);
  if (url === video.url) return new Response(html);
  if (url === poster) return new Response(png, { headers: { "content-type": "image/png" } });
  throw new Error("unexpected media request");
};
const row = JSON.parse(sql.prepare("SELECT data FROM posts WHERE id='xhs:n51'").get().data);
await repairCovers([row], db);
await repairCovers([row], db);
assert.deepEqual(urls, [video.url, poster]);
assert.equal(
  sql.prepare("SELECT data FROM records WHERE id='cover:xhs:n51'").get().data,
  "data:image/png;base64," + png.toString("base64"),
);
assert.equal(JSON.parse(sql.prepare("SELECT data FROM posts WHERE id='xhs:n51'").get().data).kind, "短视频");
for (const [type, body] of [
  ["video/mp4", png],
  ["image/svg+xml", png],
  ["image/jpeg", "not a JPEG"],
  ["image/png", new Uint8Array(1200001)],
]) {
  assert.equal(await stillImage(new Response(body, { headers: { "Content-Type": type } })), null);
}
console.log("PASS shop URLs rejected, single poster cached, no video file requests, invalid images rejected");
const short = { ...note(55), url: "https://xhslink.com/a/fixture", kind: "短视频" };
let countShort = 0;
globalThis.fetch = async (url) => {
  countShort++;
  return Response.redirect("https://shop.xiaohongshu.com/goods/123", 302);
};
assert.equal((await send([short])).results[0].status, "rejected");
assert.equal(countShort, 1);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM posts WHERE id='xhs:n55'").get().n, 0);
globalThis.fetch = async () => new Response("blocked", { status: 503 });
assert.equal((await send([short])).results[0].status, "review");
const candidate = sql.prepare("SELECT id FROM records WHERE id GLOB 'review:*'").get();
assert.equal((await decideReview(db, { key: candidate.id, approve: true })).status, 409);
assert.equal((await decideReview(db, { key: candidate.id, approve: false })).status, 200);
globalThis.fetch = async () => Response.redirect(video.url, 302);
assert.equal((await send([short])).results[0].status, "duplicate");
console.log("PASS product redirects, unknown short links, verified note aliases");
