import React, { useState, useEffect } from "react";
import { loadIntake, send } from "./api";

export function Intake({ ctx }) {
  const [data, set] = useState(),
    [pending, busy] = useState(false),
    [error, warn] = useState("");
  async function refresh() {
    try {
      set(await loadIntake());
      warn("");
    } catch (e) {
      warn(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  const pause = data?.pause;
  async function decide(op, value, question) {
    if (pending || !window.confirm(question)) return;
    busy(true);
    try {
      await send(op, value);
      await refresh();
      await ctx.pull();
      ctx.notify("服务器已确认");
    } catch (e) {
      warn(e.message);
    } finally {
      busy(false);
    }
  }
  return (
    <section className="panel stack intake">
      <div className="row wrap">
        <h3>入库复核 {data && "· " + data.rows.length + (data.more ? "+" : "")}</h3>
        <span className="space" />
        <button disabled={pending} onClick={refresh}>
          刷新
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {pause && (
        <div className="stack">
          <b>平台已暂停 · HTTP {pause.status}</b>
          <small>
            最早恢复时间 {new Date(pause.until).toLocaleString("zh-CN")}。
            {pause.manual ? "请先核实平台授权与验证状态。" : "等待期结束后自动恢复。"}
          </small>
          {pause.manual && (
            <button
              disabled={pending || Date.now() < pause.until}
              onClick={() =>
                decide("resumePlatform", pause.at, "已在平台完成验证并核实授权，确认解除云端暂停？")
              }
            >
              确认已处理并恢复
            </button>
          )}
        </div>
      )}
      {data?.rows.length === 0 && <small>暂无待复核内容</small>}
      {data?.rows.length > 0 && (
        <small>待复核内容不计入统计和预警。通过后进入正式内容库，排除后移出队列。</small>
      )}
      {data?.rows.map(({ x, key, reason, at }) => (
        <details key={key}>
          <summary>
            <b>{reason}</b>　{x.title || x.text.slice(0, 70)}
          </summary>
          <p>{x.text}</p>
          <small>
            {x.author} · {x.keyword} · 收到于 {new Date(at).toLocaleString("zh-CN")}
          </small>
          <form
            className="bar"
            onSubmit={(e) => {
              e.preventDefault();
              const date = new FormData(e.currentTarget).get("posted");
              decide(
                "reviewItem",
                { key, approve: true, publishedAt: date ? date + ":00+08:00" : undefined },
                "确认内容相关且时间无误，允许入库并执行预警规则？",
              );
            }}
          >
            <a href={x.url} target="_blank" rel="noopener noreferrer">
              核对原帖 ↗
            </a>
            {reason.includes("发布时间") && (
              <label>
                发布时间（北京时间） <input type="datetime-local" name="posted" required />
              </label>
            )}
            <button type="submit" disabled={pending}>
              通过入库
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => decide("reviewItem", { key, approve: false }, "确认排除此条？")}
            >
              排除
            </button>
          </form>
        </details>
      ))}
    </section>
  );
}
