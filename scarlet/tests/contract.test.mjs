// Exercise the repository's real routes in process, with an ephemeral SQLite
// database and synthetic records. No network listener or production env.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";

async function bundle(entry, mode = "verify") {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    define: {
      "import.meta.env.DEV": "false",
      "import.meta.env.MODE": JSON.stringify(mode),
    },
    alias: { "@": resolve("..") },
    nodePaths: [resolve("node_modules")],
    plugins: [
      {
        name: "worker-test",
        setup(b) {
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "env",
            namespace: "local",
          }));
          b.onLoad({ filter: /.*/, namespace: "local" }, () => ({
            contents: "export const env = globalThis.fixtureEnv",
          }));
        },
      },
    ],
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(result.outputFiles[0].contents).toString("base64")
  );
}

test("session, paged posts, read-only guard, ticket progression and logout", async (t) => {
  const db = new DatabaseSync(":memory:");
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    delete globalThis.fixtureEnv;
    db.close();
  });
  db.exec(readFileSync("../drizzle/0000_absent_squadron_sinister.sql", "utf8"));
  const DB = {
    batch: (statements) => statements.map((s) => s.run()),
    prepare(sql) {
      return {
        bind(...params) {
          const q = db.prepare(sql);
          return {
            all: () => ({ results: q.all(...params) }),
            first: () => q.get(...params),
            run: () => ({ meta: q.run(...params) }),
          };
        },
      };
    },
  };
  const salt = randomBytes(16),
    password = randomBytes(18).toString("hex");
  globalThis.fixtureEnv = {
    DB,
    APP_USERNAME: "fixture",
    APP_PASSWORD_SALT: salt.toString("base64url"),
    APP_PASSWORD_HASH: pbkdf2Sync(
      password,
      salt,
      210000,
      32,
      "sha256",
    ).toString("base64url"),
    APP_SESSION_SECRET: randomBytes(42).toString("hex"),
  };
  const now = Date.now();
  for (let i = 0; i < 204; i++) {
    const p = {
      id: "xhs:post-" + i,
      at: now - i,
      model: "样机",
      issue: "异味",
      mood: 2,
      platform: "xhs",
      kind: "图文笔记",
      text: "测试数据",
      publishedAt: new Date(now - 90000).toISOString(),
    };
    db.prepare(
      "INSERT INTO posts (id,model,issue,at,data) VALUES(?,?,?,?,?)",
    ).run(p.id, p.model, p.issue, p.at, JSON.stringify(p));
  }
  const a = {
    id: "xhs:post-0#0",
    key: "样机 · 异味",
    post: "xhs:post-0",
    at: now,
    lv: 2,
    type: "大号负面",
  };
  db.prepare("INSERT INTO alerts VALUES (?,?)").run(a.id, JSON.stringify(a));
  const routes = new Map();
  for (const name of ["console", "auth/session", "auth/login", "auth/logout"]) {
    routes.set(
      "/api/" + name,
      await bundle("../app/api/" + name + "/route.js"),
    );
  }
  let cookie = "",
    writes = 0;
  const pages = [];
  const messages = [];
  globalThis.fetch = async (path, init) => {
    if (path === "https://bot.invalid/test") {
      messages.push(JSON.parse(init.body));
      return Response.json({ code: 0 });
    }
    const req = new Request("https://test.invalid" + path, init);
    if (cookie) req.headers.set("cookie", cookie);
    const u = new URL(req.url);
    if (u.pathname === "/api/console") {
      if (req.method === "POST") writes++;
      else pages.push(u.searchParams.get("cursor"));
    }
    const r = await routes.get(u.pathname)[req.method](req);
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return r;
  };
  const check = await bundle("src/api.js");
  const live = await bundle("src/api.js", "existing");
  assert.equal((await check.api("info")).auth, false);
  await check.api("login", { user: "fixture", password });
  assert.equal((await live.api("info")).auth, true);
  const { data } = await check.api("state");
  assert.equal(data.posts.length, 204);
  assert.equal(data.posts[0].published, now - 90000);
  assert.equal(data.posts[0].collected, now);
  assert.equal(data.alerts[0].level, 3);
  assert.equal((await check.api("state")).data.posts.length, 204);
  assert.deepEqual(pages, ["0", "204"]);
  db.exec(
    "UPDATE posts SET data=json_set(data,'$.likes',123) WHERE id='xhs:post-0'",
  );
  assert.equal((await check.api("state")).data.posts[0].likes, 123);
  db.exec(readFileSync("ops/changes.sql", "utf8"));
  db.exec(
    "UPDATE posts SET data=json_set(data,'$.likes',567) WHERE id='xhs:post-0'",
  );
  const changed = (await check.api("state")).data.posts[0];
  assert.equal(changed.likes, 567);
  assert.equal(changed.jump.likes, 444);
  db.exec("DELETE FROM posts WHERE id='xhs:post-2'");
  assert.equal((await check.api("state")).data.posts.length, 203);
  for (const op of [
    "rules",
    "device",
    "ticket",
    "collectNow",
    "ai",
    "feishuSync",
    "briefPush",
    "fansThreshold",
  ])
    await assert.rejects(check.send(op, {}), /只读验收/);
  assert.equal(writes, 0);
  const ticket = {
    id: a.id,
    key: a.key,
    dept: "客服部",
    person: "测试员",
    note: "测试",
  };
  for (let step = 0; step < 4; step++) {
    await live.send("ticket", { ...ticket, step });
    const result = await live.api("state");
    assert.equal(result.data.orders[0].status, live.steps[step]);
    assert.equal(result.data.orders[0].history.length, step + 1);
    assert.equal(
      result.data.alerts[0].status,
      step === 3 ? "已解除" : "已转工单",
    );
  }
  await assert.rejects(live.send("ticket", { ...ticket, step: 3 }), {
    status: 409,
  });
  const health = await bundle("../lib/zero.js");
  const q = (sql, ...a) => DB.prepare(sql).bind(...a);
  for (let i = 0; i < 2; i++)
    await health.deviceStats(q, "d1", now, { battery: 74 }, 10, 7, 2);
  const v5 = (await live.api("state")).data;
  assert.equal(v5.health[0].accepted, 14);
  assert.equal(v5.health[0].duplicates, 2);
  assert.equal(Object.values(v5.health[0].hourly)[0], 14);
  assert.equal(v5.audit.filter((x) => x.op === "ticket").length, 4);
  const gateway = await bundle("../lib/gateway.js");
  const key = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO devices VALUES(?,?,?,?,?,?,?,?,?)").run(
    "dev",
    "fixture",
    await gateway.digest(key),
    "",
    0,
    300,
    1,
    "",
    0,
  );
  const entry = {
    id: "dy:sample",
    platform: "dy",
    model: "样机",
    issue: "异味",
    likes: 8,
    at: now,
  };
  db.prepare("INSERT INTO posts(id,model,issue,at,data) VALUES(?,?,?,?,?)").run(
    entry.id,
    entry.model,
    entry.issue,
    now,
    JSON.stringify(entry),
  );
  for (const likes of [999, 1]) {
    const req = new Request("https://test.invalid/ingest", {
      method: "POST",
      headers: { "x-api-key": key },
      body: JSON.stringify({
        deviceId: "dev",
        telemetry: { battery: 70 },
        items: [
          {
            sourceId: "sample",
            platform: "dy",
            kind: "短视频",
            text: "样本",
            author: "fixture",
            url: "https://www.douyin.com/video/1",
            likes,
            geo: [110.02, 30.03],
          },
        ],
      }),
    });
    const res = await gateway.ingest(req, DB, globalThis.fixtureEnv);
    assert.equal(res.status, 200);
    const changed = (await live.api("state")).data.posts.find(
      (p) => p.id === entry.id,
    );
    assert.equal(changed.likes, 999);
    assert.deepEqual(changed.geo, [110, 30]);
  }
  db.prepare("DELETE FROM posts WHERE id=?").run(entry.id);
  const from = v5.rules.fans;
  await live.send("fansThreshold", { from, to: 75000 });
  await assert.rejects(live.send("fansThreshold", { from, to: 25000 }), {
    status: 409,
  });
  assert.deepEqual((await live.api("state")).data.rules, {
    ...v5.rules,
    fans: 75000,
  });
  const body = {
    at: Date.now(),
    total: 23,
    negative: 5,
    active: 2,
    pending: 1,
  };
  globalThis.fixtureEnv.FEISHU_WEBHOOK_URL = "https://bot.invalid/test";
  await assert.rejects(live.send("briefPush", { ...body, raw: "secret" }));
  await assert.rejects(
    live.send("briefPush", { ...body, at: body.at - 660000 }),
    { status: 409 },
  );
  assert.equal(messages.length, 0);
  await live.send("briefPush", body);
  assert.equal(messages.length, 1);
  assert.match(messages[0].content.text, /样本 23 条/);
  assert.equal(messages[0].msg_type, "text");
  assert.equal(v5.orders[0].history[0].operator, "fixture");
  const reviewKey = "review:" + "a".repeat(64);
  db.prepare("INSERT INTO records VALUES(?,?)").run(
    reviewKey,
    JSON.stringify({ key: reviewKey, reason: "疑似推广" }),
  );
  assert.equal((await live.loadIntake()).rows[0].key, reviewKey);
  await live.send("reviewItem", { key: reviewKey, approve: false });
  assert.equal((await live.loadIntake()).rows.length, 0);
  await live.api("logout");
  assert.equal((await check.api("info")).auth, false);
  await assert.rejects(live.api("state"), { status: 401 });
  globalThis.fixtureEnv.RADAR_TEAM = JSON.stringify([
    {
      user: "reader",
      role: "viewer",
      salt: globalThis.fixtureEnv.APP_PASSWORD_SALT,
      hash: globalThis.fixtureEnv.APP_PASSWORD_HASH,
    },
  ]);
  await live.api("login", { user: "reader", password });
  assert.equal((await live.api("info")).role, "viewer");
  await assert.rejects(live.loadIntake(), { status: 403 });
  await assert.rejects(
    live.send("reviewItem", { key: reviewKey, approve: true }),
    { status: 403 },
  );
  assert.deepEqual((await live.api("state")).data.audit, []);
  await assert.rejects(live.send("collectNow", "__ROUND__"), { status: 403 });
  await assert.rejects(live.send("fansThreshold", { from: 75000, to: 20000 }), {
    status: 403,
  });
  await assert.rejects(live.send("briefPush", body), { status: 403 });
  assert.equal(messages.length, 1);
  globalThis.fixtureEnv.RADAR_TEAM = "[]";
  await assert.rejects(live.api("state"), { status: 401 });

  await live.api("login", { user: "fixture", password });
  const add = db.prepare(
    "INSERT INTO posts (id,model,issue,at,data) VALUES(?,?,?,?,?)",
  );
  db.exec("BEGIN");
  for (let i = 203; i < 10000; i++) {
    const id = "dy:batch-" + i;
    add.run(
      id,
      "样机",
      "异味",
      now,
      JSON.stringify({
        id,
        at: now,
        model: "样机",
        issue: "异味",
        mood: 2,
        platform: "dy",
        text: "批量测试",
      }),
    );
  }
  db.exec("COMMIT");
  let calls = 0;
  const result = await live.api("state", (p) => {
    assert.equal(p.total, 10000);
    assert.equal(p.done, 400 + calls * 1000);
    assert.ok(
      p.today.total >= 9797 ||
        (Date.now() - now > 0 &&
          new Date(now + 28800000).getUTCDate() !==
            new Date(Date.now() + 28800000).getUTCDate()),
    );
    calls++;
  });
  assert.equal(calls, 10);
  assert.equal(new Set(result.data.posts.map((p) => p.id)).size, 10000);
});

test("local emotion evidence, duplicate groups, surge and report boundaries", async () => {
  const a = await bundle("src/analysis.js");
  assert.equal(a.emotions({ text: "不想退款" }).length, 0);
  const pixels = Uint8Array.from({ length: 288 }, (_, i) =>
    i % 4 === 3 ? 255 : (Math.floor(i / 4) % 2) * 240,
  );
  const hash = a.coverSignature(pixels);
  assert.equal(hash.length, 64);
  assert.deepEqual(
    a.matchCovers([
      { row: 1, hash },
      { row: 2, hash },
      { row: 3, hash: hash.map((x) => !x) },
    ]),
    [[1, 2]],
  );
  assert.equal(a.coverSignature(new Uint8Array(288).fill(255)), null);
  assert.equal(a.emotions({ text: "直接退款" }).at(-1).evidence, "退款");
  const x = {
    text: "今天遇到基站漏水的问题，联系了客服还是很担心",
    model: "样机",
    issue: "漏水",
  };
  const now = Date.parse("2026-05-09T08:23:00+08:00");
  const rows = Array.from({ length: 4 }, (_, i) => ({
    ...x,
    id: String(i),
    platform: i ? "抖音" : "小红书",
    time: now - i * 5000,
    tone: "负向",
  }));
  assert.equal(
    a.duplicateGroups([...rows, { ...x, text: "无关内容" }]).length,
    2,
  );
  assert.equal(a.duplicateGroups(rows)[0].list.length, 4);
  const [risk] = a.risks(
    { posts: rows, orders: [], alerts: [], rules: { fans: 500 } },
    now,
  );
  assert.deepEqual(risk.tags, ["10 分钟突增", "跨平台讨论"]);
  assert.equal(risk.trend, "升温");
  assert.equal(a.period(0, now)[1], now - 23 * 60000);
  assert.equal(a.period(1, now)[1], now - 23 * 60000 - 14 * 3600000);
});
