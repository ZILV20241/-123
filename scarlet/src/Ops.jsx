import { useScope } from "./useScope";
import { speak, stopVoice } from "./voice";
import React, { useState, useEffect } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Expand,
  Volume2,
  Download,
  ScanLine,
} from "lucide-react";
import { fmt, label, levels, aggregate, day, hour, pct } from "./domain";
import { by, score, summary, neg, delta, recent } from "./insights";
import Planet from "./Planet";
export function Speak({ text, notify }) {
  const [playing, play] = useState(false);
  useEffect(() => {
    const change = (e) => play(e.detail.speaking);
    window.addEventListener("zero-voice", change);
    return () => window.removeEventListener("zero-voice", change);
  }, []);
  return (
    <button onClick={() => (playing ? stopVoice() : speak(text, notify))}>
      <Volume2 />
      {playing ? "停止播报" : "语音播报"}
    </button>
  );
}
export function Documents({ list, text }) {
  const [busy, set] = useState("");
  return (
    <div className="bar">
      {["docx", "xlsx", "pdf"].map((type, i) => (
        <button
          key={type}
          disabled={!!busy}
          onClick={async () => {
            set(type);
            try {
              const { generate } = await import("./reports");
              await generate(type, text, list);
            } finally {
              set("");
            }
          }}
        >
          <Download />
          {type === busy ? "生成中…" : ["Word", "Excel", "PDF"][i]}
        </button>
      ))}
    </div>
  );
}
export function Advisor({ ctx, api, question, rows, mode = "分析" }) {
  const [answer, set] = useState(""),
    [loading, wait] = useState(false);
  const top = aggregate(neg(rows))
    .slice(0, 5)
    .map((g) => [g.key, g.neg]);
  if (!ctx.info.ai) return null;
  return (
    <div className="modelbox">
      <button
        disabled={loading}
        onClick={async () => {
          if (
            !window.confirm(
              "发送问题及样本汇总到 DeepSeek 研判？可能产生费用。",
            )
          )
            return;
          wait(true);
          ctx.zero.think(true);
          try {
            set(
              (
                await api("advisor", {
                  question,
                  mode,
                  summary: {
                    count: rows.length,
                    negative: neg(rows).length,
                    top,
                  },
                })
              ).answer,
            );
          } catch (e) {
            set(e.message);
          } finally {
            wait(false);
            ctx.zero.think(false);
          }
        }}
      >
        {loading ? "生成中…" : "AI " + mode}
      </button>
      <small>发送问题和汇总数字，不含原帖正文</small>
      {answer && <pre>{answer}</pre>}
    </div>
  );
}
function H({ title, children }) {
  return (
    <div className="title">
      <h3>
        <i />
        {title}
      </h3>
      <span className="space" />
      {children}
    </div>
  );
}
function meters(rows, open) {
  const result = by(rows, "issue");
  return result.map((g) => (
    <button
      key={g.name}
      className="meter"
      onClick={() => open("list", { title: g.name, list: g.list })}
    >
      <span>{g.name}</span>
      <span className="rail">
        <span style={{ width: pct(g.list.length, rows.length) }} />
      </span>
      <b>{g.list.length}</b>
      <small>{pct(g.list.length, rows.length)}</small>
    </button>
  ));
}
export function Quality({ ctx }) {
  const { data: d, now, open } = ctx;
  const [days, period] = useState(7),
    [model, pick] = useState("");
  const groups = by(recent(d.posts, now, days), "model"),
    older = recent(d.posts, now - days * day, days);
  const item = groups.find((g) => g.name === model) || groups[0];
  useScope(
    ctx,
    (item?.name || "机型") + " · 近 " + days + " 天",
    item?.list || [],
  );
  const history = (m) => neg(older.filter((p) => p.model === m)).length;
  const inspect = (r, name) => open("list", { list: r, title: name });
  return (
    <div className="page quality">
      <div className="headline">
        <h1>
          <i />
          产品质量
        </h1>
        <span className="space" />
        {[1, 7, 14].map((n) => (
          <button
            key={n}
            className={days === n ? "hot" : ""}
            onClick={() => period(n)}
          >
            近 {n} 天
          </button>
        ))}
      </div>
      {item ? (
        <>
          <div className="profile panel">
            <div>
              <small className="mono">PRODUCT INTELLIGENCE</small>
              <h2>{item.name}</h2>
              <button onClick={() => inspect(item.list, item.name)}>
                查看全部提及 <ArrowUpRight />
              </button>
            </div>
            <div
              className="gauge"
              style={{ "--value": score(item.list) + "%" }}
            >
              <div>
                <b>{score(item.list)}</b>
                <small>舆情健康度</small>
              </div>
            </div>
            <div>
              <small>负面提及</small>
              <strong>{item.bad}</strong>
              <small>较上期 {delta(item.bad, history(item.name))}</small>
            </div>
          </div>
          <div className="panel">
            <H title="问题分布">
              <small>仅统计负面帖子</small>
            </H>
            {item.bad ? meters(neg(item.list), open) : <p>暂无负面记录</p>}
          </div>
          <div className="panel scroll">
            <H title="机型对比">
              <button
                className="text"
                onClick={() =>
                  open("report", {
                    title: "产品质量 · " + item.name,
                    list: item.list,
                  })
                }
              >
                导出当前机型 <Download />
              </button>
            </H>
            <table>
              <thead>
                <tr>
                  {[
                    "机型",
                    "健康度",
                    "声量",
                    "负面数",
                    "负面占比",
                    "上期负面数",
                    "变化",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.name} className={g === item ? "chosen" : ""}>
                    <td>
                      <button
                        className="text bold"
                        onClick={() => pick(g.name)}
                      >
                        {g.name}
                        <ChevronRight />
                      </button>
                    </td>
                    <td>{score(g.list)}</td>
                    <td>{g.list.length}</td>
                    <td>
                      <button
                        className="text red"
                        onClick={() => inspect(neg(g.list), g.name + " · 负面")}
                      >
                        {g.bad}
                      </button>
                    </td>
                    <td>{pct(g.bad, g.list.length)}</td>
                    <td>{history(g.name)}</td>
                    <td>{delta(g.bad, history(g.name))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              健康度为非负面帖子占比，四舍五入到整数。负面提及不等同于核实的产品故障。上期为前一个等长时间段。
            </p>
          </div>
        </>
      ) : (
        <p>此时段暂无监测数据</p>
      )}
    </div>
  );
}
export function Pulse({ ctx, api }) {
  const { data: d, now, open, go, notify } = ctx,
    s = summary(d, now);
  const items = [
    [
      "今日声量",
      d.posts.filter(
        (p) => fmt(p.time, true).slice(0, 10) === fmt(now, true).slice(0, 10),
      ).length,
    ],
    ["舆情健康度", score(s.current)],
    ["负面变化", delta(s.bad.length, s.older)],
    ["高危及以上", s.active.filter((a) => a.level >= 3).length],
    ["待完成工单", s.pending.length],
    ["平均响应", s.response],
    ["每小时新增", d.posts.filter((p) => p.time > now - hour).length],
    [
      "采集状态",
      d.devices.some((m) => m.active && now - m.beat < 3000 * m.frequency)
        ? "设备在线"
        : "暂无心跳",
    ],
  ];
  return (
    <div className="page pulse">
      <div className="headline">
        <h1>
          <i />
          态势研判
        </h1>
        <span className="space" />
        <Speak text={s.text} notify={notify} />
        <button
          onClick={() =>
            open("report", { title: "近 24 小时", list: s.current })
          }
        >
          导出报告
        </button>
      </div>
      <div className="miniStats">
        {items.map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="panel expert">
        <H title="近 24 小时研判">
          <small>系统统计</small>
        </H>
        <p>{s.text}</p>
        <div className="bar">
          {s.top && (
            <button
              className="primary"
              onClick={() =>
                open("list", { title: s.top.key, list: s.top.list })
              }
            >
              核对焦点原帖 <ArrowUpRight />
            </button>
          )}
          <button onClick={() => go(5)}>产品质量</button>
          <button onClick={() => go(3, 1)}>工单处置</button>
          <button onClick={() => go(6)}>驾驶舱</button>
        </div>
        <Advisor
          ctx={ctx}
          api={api}
          question="概括当前品牌风险，列出核查顺序"
          rows={s.current}
        />
      </div>
      <div className="panel">
        <H title="按入库时间回算">
          <small>北京时间 08:00 / 18:00</small>
        </H>
        {d.briefs?.map((b) => (
          <button
            className="linkrow"
            key={b.name + b.time}
            onClick={() => open("brief", b)}
          >
            {b.name} · {fmt(b.time)}
            <ChevronRight />
          </button>
        ))}
        {!d.briefs?.length && <p>服务运行到下一时段后生成。</p>}
      </div>
      <p>
        健康度为近 24 小时非负面占比，负面条数与此前 24
        小时相比。平均响应取记录了首次响应的预警。数据不足时显示横线。
      </p>
    </div>
  );
}
export function Cockpit({ ctx }) {
  const { data: d, now, open, go, info } = ctx,
    s = summary(d, now),
    top = by(s.current, "model").slice(0, 5);
  const [cycle, rotate] = useState(true),
    [index, next] = useState(0),
    [clock, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!cycle) return;
    const id = setInterval(() => next((n) => (n + 1) % 3), 10000);
    return () => clearInterval(id);
  }, [cycle]);
  const list = [
    s.current.slice(0, 4),
    s.bad.slice(0, 4),
    [...s.current].sort((a, b) => b.likes - a.likes).slice(0, 4),
  ][index];
  return (
    <div className="wall">
      <div className="wallhead">
        <div>
          <small className="mono">
            STONE RADAR　 /　
            {info.preview ? "模拟分布" : info.verify ? "只读验收" : "监测数据"}
          </small>
          <h1>
            石头科技　<span>舆情驾驶舱</span>
          </h1>
        </div>
        <span className="space" />
        <b>
          {new Date(clock).toLocaleTimeString("zh-CN", {
            timeZone: "Asia/Shanghai",
            hour12: false,
          })}
        </b>
        <button onClick={() => rotate(!cycle)}>
          {cycle ? "暂停轮播" : "开始轮播"}
        </button>
        <button
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen?.()
          }
        >
          <Expand />
          全屏
        </button>
        <button onClick={() => go(0)}>返回工作台</button>
      </div>
      <div className="wallstats">
        {[
          ["24H 声量", s.current.length],
          ["负面占比", pct(s.bad.length, s.current.length)],
          ["健康度", score(s.current)],
          ["未解除预警", s.active.length],
          ["待办工单", s.pending.length],
          ["已闭环", d.orders.length - s.pending.length],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="wallgrid">
        <div className="stack">
          <section>
            <H title="机型负面排行" />
            {top.map((g) => (
              <button
                key={g.name}
                className="meter"
                onClick={() =>
                  open("list", { title: g.name, list: neg(g.list) })
                }
              >
                <span>{g.name}</span>
                <span className="rail">
                  <span style={{ width: pct(g.bad, top[0].bad) }} />
                </span>
                <b>{g.bad}</b>
              </button>
            ))}
          </section>
          <section>
            <H title="问题分布" />
            {meters(s.bad, open).slice(0, 5)}
          </section>
        </div>
        <Planet ctx={ctx} />
        <div className="stack">
          <section>
            <H title="未解除预警">
              <button className="text" onClick={() => go(3)}>
                查看全部 <ArrowUpRight />
              </button>
            </H>
            {[...s.active]
              .sort((a, b) => b.level - a.level)
              .slice(0, 4)
              .map((a) => (
                <button
                  key={a.id}
                  className="watch"
                  onClick={() => ctx.war(a.key)}
                >
                  <small className={"badge c" + a.level}>
                    {levels[a.level]}
                  </small>
                  {a.key}
                </button>
              ))}
            {!s.active.length && <p>暂无预警</p>}
          </section>
          <section>
            <H title="零 · 监测摘要" />
            <p>{s.text}</p>
            <button className="text red" onClick={() => go(7)}>
              进入研判 <ArrowUpRight />
            </button>
          </section>
        </div>
      </div>
      <section className="feed">
        <H title={["最新入库内容", "负面提及", "高赞内容"][index]} />
        <div>
          {list.map((p) => (
            <button key={p.id} onClick={() => open("post", p)}>
              <small>
                {fmt(p.time)} · {p.platform}
              </small>
              <span>{p.text}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
function Media({ p }) {
  if (!p.media)
    return (
      <div className="fallback">
        <ScanLine />
        <small>{p.kind} · 暂无授权媒体</small>
      </div>
    );
  return !p.coverOnly && p.kind === "视频" ? (
    <video controls src={p.media} preload="none" />
  ) : (
    <img src={p.media} alt={label(p)} loading="lazy" />
  );
}
export function Analyse({ p, ctx, api }) {
  const { open, data: d, info } = ctx;
  const others = d.posts.filter(
    (x) => x.id !== p.id && x.model === p.model && x.issue === p.issue,
  );
  const [draft, show] = useState(false);
  useEffect(() => show(false), [p.id]);
  return (
    <>
      <p>
        {p.comments ?? "—"} 评论　{p.saves ?? "—"} 收藏　{p.followers} 粉丝
      </p>
      {p.summary && (
        <pre>
          {p.theme || "内容摘要"} · {p.summary}
        </pre>
      )}
      <div className="panel">
        <H title="内容研判" />
        <p>
          {p.model}　/　{p.issue}　/　{p.tone}
        </p>
        <small>采集源标注 · 同机型同问题 {others.length} 条</small>
        <div className="bar">
          <button
            onClick={() => open("list", { title: "相关内容", list: others })}
          >
            相似记录
          </button>
          <button onClick={() => show(!draft)}>回复建议</button>
          {!info.verify && (
            <button
              className="primary"
              onClick={() => open("direct", { key: label(p), id: p.id })}
            >
              创建工单
            </button>
          )}
        </div>
        {draft && (
          <p>
            建议草稿 · 您好，感谢您反馈{p.model}的{p.issue}
            问题。为便于核实，烦请通过官方客服渠道补充使用环境和出现问题的时间，请勿公开个人联系方式。我们会进一步跟进。
          </p>
        )}
        <Advisor
          ctx={ctx}
          api={api}
          rows={[p]}
          mode="回复建议"
          question={label(p) + " · " + p.tone}
        />
      </div>
      {p.url && (
        <a className="btn" target="_blank" rel="noreferrer" href={p.url}>
          打开原帖 <ArrowUpRight />
        </a>
      )}
    </>
  );
}
export function Patrol({ rows, ctx, api }) {
  const [idx, set] = useState(0);
  useEffect(() => set(0), [rows[0]?.id, rows.length]);
  const i = Math.min(idx, rows.length - 1),
    p = rows[i];
  if (!p) return <p>暂无内容</p>;
  return (
    <div className="patrol">
      <div className="panel">
        <div className="bar">
          <button onClick={() => set(i - 1)} disabled={!i}>
            上一条
          </button>
          <small>
            {i + 1} / {rows.length}
          </small>
          <button onClick={() => set(i + 1)} disabled={i + 1 >= rows.length}>
            下一条
          </button>
        </div>
        <button
          onClick={() =>
            ctx.open("assistant", {
              query: "这条严重吗？",
              scope: {
                title: p.author + " · " + label(p),
                key: label(p),
                rows: [p],
                post: p,
              },
            })
          }
        >
          问零 · 分析此条
        </button>
        <Media p={p} />
        <h3>
          {p.author} · {p.platform}
        </h3>
        <small>
          {fmt(p.time, true)} · {p.likes} 赞
        </small>
        <p>{p.text}</p>
      </div>
      <div>
        <Analyse p={p} ctx={ctx} api={api} />
      </div>
    </div>
  );
}
export function Waterfall({ rows, ctx }) {
  const [max, show] = useState(18);
  return (
    <>
      <div className="water">
        {rows.slice(0, max).map((p) => (
          <article key={p.id}>
            <Media p={p} />
            <button className="text" onClick={() => ctx.open("post", p)}>
              {p.text}
            </button>
            <small>
              {p.platform} · {p.author}　{p.likes} 赞
            </small>
          </article>
        ))}
      </div>
      {rows.length > max && (
        <button onClick={() => show(max + 18)}>加载更多</button>
      )}
      {!rows.length && <p>暂无匹配内容</p>}
    </>
  );
}
export function Life({ rows, open }) {
  const groups = by(
    rows.map((p) => ({ ...p, date: fmt(p.time, true).slice(0, 10) })),
    "date",
  )
    .sort((a, b) => b.name.localeCompare(a.name))
    .slice(0, 7);
  return (
    <div className="panel">
      <H title="事件演化" />
      {groups.map((g) => (
        <button
          key={g.name}
          className="meter"
          onClick={() => open("list", { title: g.name, list: g.list })}
        >
          <span>{g.name}</span>
          <span className="rail">
            <span style={{ width: pct(g.bad, g.list.length) }} />
          </span>
          <small>
            负面 {g.bad} / {g.list.length}
          </small>
        </button>
      ))}
      <p>最近 7 个有记录的日期，红条为当日负面占比。</p>
    </div>
  );
}
