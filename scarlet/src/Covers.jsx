import React, { useEffect, useState, useRef } from "react";
import { coverSignature, matchCovers } from "./analysis";

// Read only thumbnails already cached on this origin. Work sequentially to bound memory.
async function signature(row, signal) {
  const r = await fetch(row.media, { signal, redirect: "error" });
  if (!r.ok || !r.headers.get("content-type")?.startsWith("image/"))
    return null;
  const blob = await r.blob();
  if (blob.size > 6 * 1024 * 1024) return null;
  const bmp = await createImageBitmap(blob, {
    resizeWidth: 9,
    resizeHeight: 8,
    resizeQuality: "high",
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 9;
    canvas.height = 8;
    const c = canvas.getContext("2d");
    c.drawImage(bmp, 0, 0);
    return coverSignature(c.getImageData(0, 0, 9, 8).data);
  } finally {
    bmp.close();
  }
}

export default function Covers({ rows, open }) {
  const candidates = rows
    .filter((p) => p.media && p.kind !== "评论")
    .slice(0, 60);
  const [result, set] = useState(null),
    [loading, progress] = useState(null);
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  if (candidates.length < 2) return null;
  async function run() {
    const ctrl = new AbortController();
    active.current = ctrl;
    const found = [];
    set(null);
    for (let i = 0; i < candidates.length; i++) {
      progress(i);
      const row = candidates[i],
        timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        const hash = await signature(row, ctrl.signal);
        if (hash) found.push({ row, hash });
      } catch {
      } finally {
        clearTimeout(timer);
      }
      if (ctrl.signal.aborted) {
        progress(null);
        return;
      }
    }
    set({
      groups: matchCovers(found),
      valid: found.length,
      count: candidates.length,
    });
    progress(null);
  }
  return (
    <section className="panel stack">
      <div className="bar">
        <h3>相似封面复核</h3>
        <span className="space" />
        {loading === null ? (
          <button onClick={run}>检查 {candidates.length} 张缓存封面</button>
        ) : (
          <button onClick={() => active.current.abort()}>
            取消检查　{loading}/{candidates.length}
          </button>
        )}
      </div>
      <small>
        在本机比对当前筛选结果的前 60 张缓存封面。相似封面不代表视频或正文相同。
        {result &&
          "本次可比较 " +
            result.valid +
            "/" +
            result.count +
            " 张，发现 " +
            result.groups.length +
            " 组疑似相似封面。"}
      </small>
      {result?.groups.map((group) => (
        <button
          key={group[0].id}
          className="zcover"
          onClick={() => open("list", { title: "疑似相似封面", list: group })}
        >
          {group.slice(0, 5).map((p) => (
            <img key={p.id} alt="" width="48" height="48" src={p.media} />
          ))}
          <b>{group.length} 条 · 查看原帖</b>
        </button>
      ))}
    </section>
  );
}
