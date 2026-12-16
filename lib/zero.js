// Versioned reads share the existing console session. The legacy cursor remains unchanged.
const hour = 3600000;
function number(p, key) {
  const x = Number(p.get(key));
  return Number.isSafeInteger(x) && x > 0 ? x : 0;
}
function page(rows, n) {
  const batch = rows.slice(0, n);
  return {
    posts: batch.map((x) => JSON.parse(x.data)),
    before: rows.length > n ? batch.at(-1).seq : 0,
  };
}
export async function historyPage(q, p) {
  const rows = await q(
    "SELECT seq,data FROM posts WHERE seq<? ORDER BY seq DESC LIMIT 1001",
    number(p, "before"),
  ).all();
  return page(rows.results, 1000);
}
export async function zeroRead(q, p, session) {
  const start = Date.now(),
    cursor = number(p, "cursor"),
    since = number(p, "since");
  const installed = await q(
    "SELECT name FROM sqlite_master WHERE type='trigger' AND name='zero_post_update'",
  ).first();
  const latest = installed
    ? (await q("SELECT COALESCE(MAX(rev),0) AS n FROM zero_updates").first()).n
    : 0;
  const changes =
    installed && cursor
      ? (
          await q(
            `SELECT z.rev,z.at,z.likes,z.comments,z.post_id,p.data FROM zero_updates z LEFT JOIN posts p ON p.id=z.post_id WHERE z.rev>? AND z.rev<=? ORDER BY z.rev LIMIT 401`,
            since,
            latest,
          ).all()
        ).results
      : [];
  const reset = !cursor || changes.length > 400 || since > latest;
  const out = {
    version: 5,
    reset,
    since: latest,
    tracked: !!installed,
    removed: [],
    patches: [],
    before: 0,
    more: false,
  };
  const rows = reset
    ? (await q("SELECT seq,data FROM posts ORDER BY seq DESC LIMIT 401").all())
        .results
    : (
        await q(
          "SELECT seq,data FROM posts WHERE seq>? ORDER BY seq LIMIT 1001",
          cursor,
        ).all()
      ).results;
  if (reset) {
    Object.assign(out, page(rows, 400));
    out.cursor = rows[0]?.seq || 0;
    const midnight =
      Math.floor((start + 8 * hour) / (24 * hour)) * 24 * hour - 8 * hour;
    out.today = await q(
      `SELECT count(*) AS total,coalesce(sum(json_extract(data,'$.mood')=2),0) AS negative,coalesce(sum(json_extract(data,'$.platform')='xhs'),0) AS xhs,coalesce(sum(json_extract(data,'$.platform')='dy'),0) AS dy FROM posts WHERE at>=? AND at<=?`,
      midnight,
      start,
    ).first();
    out.count = (await q("SELECT count(*) AS n FROM posts").first()).n;
  } else {
    const batch = rows.slice(0, 1000);
    out.posts = batch.map((r) => JSON.parse(r.data));
    out.cursor = batch.at(-1)?.seq || cursor;
    out.more = rows.length > 1000;
    for (const row of changes) {
      if (!row.data) out.removed.push(row.post_id);
      else
        out.patches.push({
          ...JSON.parse(row.data),
          jump: { at: row.at, likes: row.likes, comments: row.comments },
        });
    }
    // Without the optional index, cycle through the old rows as well as reading additions.
    if (!installed) {
      const check = number(p, "scan") || cursor;
      const scan = (
        await q(
          "SELECT seq,data FROM posts WHERE seq<=? ORDER BY seq DESC LIMIT 400",
          check,
        ).all()
      ).results;
      out.patches = scan.map((x) => JSON.parse(x.data));
      out.scan = scan.length === 400 ? scan.at(-1).seq - 1 : 0;
      if (scan.length < 400)
        out.count = (await q("SELECT count(*) AS n FROM posts").first()).n;
    }
  }
  const audit =
    session.role === "admin"
      ? (
          await q(
            "SELECT data FROM records WHERE id GLOB 'zero:audit:*' ORDER BY id DESC LIMIT 100",
          ).all()
        ).results
      : [];
  out.audit = audit.map((x) => JSON.parse(x.data));
  out.health = (
    await q("SELECT data FROM records WHERE id GLOB 'zero:device:*'").all()
  ).results.map((x) => JSON.parse(x.data));
  out.role = session.role;
  out.serverMs = Date.now() - start;
  return out;
}
export async function audit(q, user, op, status, usage) {
  // Never store prompt, arguments, credentials, keys or post contents.
  const at = Date.now();
  const entry = { user, at, op, status, tokens: usage?.total_tokens || 0 };
  await q(
    "INSERT INTO records(id,data) VALUES(?,?)",
    "zero:audit:" + at + ":" + crypto.randomUUID(),
    JSON.stringify(entry),
  ).run();
  await q(
    "DELETE FROM records WHERE id GLOB 'zero:audit:*' AND id < ?",
    "zero:audit:" + (at - 90 * 24 * hour),
  ).run();
}
export async function deviceStats(
  q,
  deviceId,
  at,
  info,
  received,
  accepted,
  rejected,
) {
  const stamp = Math.floor((at + 8 * hour) / (24 * hour));
  const key = "zero:device:" + deviceId;
  const bucket = Math.floor(at / hour);
  const duplicates = Math.max(0, received - accepted - rejected);
  await q(
    `INSERT INTO records(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=json_object(
 'deviceId',?,'at',?,'info',coalesce(json_extract(excluded.data,'$.info'),json_extract(records.data,'$.info')),
 'stamp',?,'received',?+CASE WHEN json_extract(records.data,'$.stamp')=? THEN json_extract(records.data,'$.received') ELSE 0 END,
 'accepted',?+CASE WHEN json_extract(records.data,'$.stamp')=? THEN json_extract(records.data,'$.accepted') ELSE 0 END,
 'rejected',?+CASE WHEN json_extract(records.data,'$.stamp')=? THEN json_extract(records.data,'$.rejected') ELSE 0 END,
 'duplicates',?+CASE WHEN json_extract(records.data,'$.stamp')=? THEN json_extract(records.data,'$.duplicates') ELSE 0 END,
 'bucket',?,'hourly',json_set(CASE WHEN json_extract(records.data,'$.stamp')=? THEN json_extract(records.data,'$.hourly') ELSE '{}' END,?,?+CASE WHEN json_extract(records.data,'$.bucket')=? THEN coalesce(json_extract(records.data,?),0) ELSE 0 END))`,
    key,
    JSON.stringify({
      deviceId,
      at,
      info,
      stamp,
      received,
      accepted,
      rejected,
      duplicates,
      bucket,
      hourly: { [bucket]: accepted },
    }),
    deviceId,
    at,
    stamp,
    received,
    stamp,
    accepted,
    stamp,
    rejected,
    stamp,
    duplicates,
    stamp,
    bucket,
    stamp,
    "$." + bucket,
    accepted,
    bucket,
    "$.hourly." + bucket,
  ).run();
}
