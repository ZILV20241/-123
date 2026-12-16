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
  globalThis.fetch = async (path, init) => {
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
  assert.deepEqual(pages, ["0", "200", "204"]);
  for (const op of [
    "rules",
    "device",
    "ticket",
    "collectNow",
    "ai",
    "feishuSync",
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
  await live.api("logout");
  assert.equal((await check.api("info")).auth, false);
  await assert.rejects(live.api("state"), { status: 401 });
});
