import { useScope } from "./useScope";
import Covers from "./Covers";
import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  FileText,
  Fingerprint,
  Play,
  Pause,
  Radio,
  Search,
  Settings2,
  ShieldAlert,
  AudioLines,
} from "lucide-react";
import { day, hour, fmt, label, pct, cn, platforms } from "./domain";
import { neg, by, recent, score } from "./insights";
import {
  emotions,
  feelings,
  engagement,
  roles,
  tasks,
  periods,
  period,
  report,
  duplicateGroups,
} from "./analysis";
import { Documents, Speak, Advisor } from "./Ops";
import { api } from "./api";
export const skins = [
  ["猩红协议", "#ff354e", 0],
  ["极夜幽蓝", "#45baff", 210],
  ["白昼实验室", "#1565ce", 218],
  ["深空紫晶", "#b790ff", 276],
  ["黑金典藏", "#f3c477", 49],
];
export const centers = [
  "实时监测",
  "危机作战室",
  "AI 分析中心",
  "报告中心",
  "系统管理",
  "内容复核",
];
const icons = [
  Radio,
  ShieldAlert,
  AudioLines,
  FileText,
  Settings2,
  Fingerprint,
];
export function persist(k, v) {
  try {
    localStorage.setItem("zero:" + k, JSON.stringify(v));
  } catch {}
}
export function read(k, d) {
  try {
    return JSON.parse(localStorage.getItem("zero:" + k)) ?? d;
  } catch {
    return d;
  }
}
export function useSetting(key, initial) {
  const [v, set] = useState(() => read(key, initial));
  return [
    v,
    (next) => {
      set(next);
      persist(key, next);
    },
  ];
}
export function chime() {
  if (!read("sound", false) || !window.AudioContext) return;
  const c = new AudioContext();
  for (const [i, f] of [392, 587, 784].entries()) {
    const osc = c.createOscillator(),
      g = c.createGain(),
      t = c.currentTime + i * 0.087;
    osc.frequency.value = f;
    osc.connect(g);
    g.connect(c.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.013);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.start(t);
    osc.stop(t + 0.48);
  }
  setTimeout(() => c.close(), 1200);
}
export function Quick({ ctx }) {
  const [q, type] = useState("");
  const { data: d, open, go } = ctx;
  const hit = (t) => t.toLowerCase().includes(q.toLowerCase().trim());
  const links = [
    "态势总览",
    "事件中心",
    "内容库",
    "预警与工单",
    "采集管理",
    "产品质量",
    "驾驶舱",
    "态势研判",
    ...centers,
  ];
  const groups = [
    ["工作区", links.flatMap((x, i) => (hit(x) ? [[x, () => go(i)]] : []))],
    [
      "工单",
      d.orders
        .filter((t) => hit(t.key + t.person + t.dept + t.note))
        .slice(0, 6)
        .map((t) => [t.key + " · " + t.person, () => open("native", t)]),
    ],
    [
      "事件",
      ctx.events
        .filter((g) => hit(g.key))
        .slice(0, 6)
        .map((g) => [
          g.key + " · " + g.list.length,
          () => open("event", g.key),
        ]),
    ],
    [
      "原帖",
      d.posts
        .filter((p) => hit(p.text + p.author + p.model + p.platform))
        .slice(0, 12)
        .map((p) => [p.author + " · " + p.text, () => open("post", p)]),
    ],
  ];
  const first = groups.find(([, a]) => a.length)?.[1][0];
  return (
    <div className="quick stack">
      <input
        autoFocus
        type="search"
        placeholder="搜索机型、事件、原帖、工单和功能"
        value={q}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) first?.[1]();
        }}
      />
      {!first && <p>没有匹配结果</p>}
      {groups.map(([name, items]) =>
        items.length ? (
          <div key={name}>
            <small>{name}</small>
            {items.map(([title, fn], i) => (
              <button key={i} onClick={fn}>
                <span>{title}</span>
                <ChevronRight />
              </button>
            ))}
          </div>
        ) : null,
      )}
    </div>
  );
}
function Kpis({ rows }) {
  return (
    <div className="zkpis">
      {rows.map(([name, v, hint]) => (
        <div key={name}>
          <small>{name}</small>
          <b>{v}</b>
          {hint && <small>{hint}</small>}
        </div>
      ))}
    </div>
  );
}
export function Warm({ state }) {
  const a = state.today;
  return (
    <div className="warm stack">
      <div className="mono">ZERO　 /　TODAY</div>
      <h1>今日监测概况</h1>
      <Kpis
        rows={[
          ["总声量", a.total],
          ["小红书", a.xhs],
          ["抖音", a.dy],
          ["负面占比", pct(a.negative, a.total)],
        ]}
      />
      <progress value={state.done} max={state.total} />
      <small>
        正在加载历史记录　{cn(state.done)} / {cn(state.total)}
      </small>
    </div>
  );
}
function BarChart({ groups, open, title }) {
  const peak = Math.max(1, ...groups.map((g) => g.list.length));
  return (
    <div className="panel stack">
      <h3>{title}</h3>
      {groups.map((g) => (
        <button
          className="zbar"
          key={g.name}
          onClick={() => open("list", { title: g.name, list: g.list })}
        >
          <span>{g.name}</span>
          <i>
            <i style={{ width: (g.list.length / peak) * 100 + "%" }} />
          </i>
          <b>{g.list.length}</b>
        </button>
      ))}
      {!groups.length && <p>暂无样本</p>}
    </div>
  );
}
function Live({ ctx }) {
  const { data: d, now, open, events } = ctx;
  const [filter, change] = useState("全部动态"),
    [frozen, freeze] = useState(null);
  const rows = frozen || d.posts;
  const list = rows.filter(
    (p) =>
      filter === "全部动态" ||
      p.platform === filter ||
      (filter === "仅负面" && p.tone === "负向"),
  );
  useScope(ctx, "实时监测 · " + filter, list);
  const active = events.filter((g) => g.tags.length || g.active.length);
  return (
    <>
      <Kpis
        rows={[
          [
            "近 10 分钟",
            d.posts.filter((p) => p.time > now - 600000).length,
            "入库记录",
          ],
          ["近 1 小时负面", neg(recent(d.posts, now, 1 / 24)).length],
          ["异常事件", active.length, "含未解除预警"],
          ["待完成工单", d.orders.filter((t) => t.step < 3).length],
        ]}
      />
      <div className="zcols">
        <div className="panel stack">
          <div className="bar">
            <h3>最新入库</h3>
            <span className="space" />
            <select value={filter} onChange={(e) => change(e.target.value)}>
              {["全部动态", "仅负面", ...platforms].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button onClick={() => freeze(frozen ? null : d.posts)}>
              {frozen ? <Play /> : <Pause />}
              {frozen ? "恢复" : "暂停"}
            </button>
          </div>
          {list.slice(0, 30).map((p) => (
            <button
              className="stream"
              key={p.id}
              onClick={() => open("post", p)}
            >
              <small>
                {fmt(p.time)}　{p.platform}　{p.model}　
                <span className={p.tone === "负向" ? "red" : ""}>{p.tone}</span>
              </small>
              <span>{p.text}</span>
            </button>
          ))}
          {!list.length && <p>暂无匹配内容</p>}
        </div>
        <div className="stack">
          <div className="panel stack">
            <h3>需要核查的事件</h3>
            {active.slice(0, 12).map((g) => (
              <button
                key={g.key}
                className="stream"
                onClick={() => ctx.war(g.key)}
              >
                <b>
                  {g.key}　<ArrowUpRight />
                </b>
                <small className="red">
                  {g.tags.join(" / ") || "未解除预警"}
                </small>
                <small>
                  近 1 小时负面 {g.last} 条　{g.trend}
                </small>
              </button>
            ))}
            {!active.length && <p>未发现异常</p>}
            <small>信号用于人工筛查。跨平台讨论不代表存在传播关系。</small>
          </div>
          <BarChart
            title="近 24 小时负面问题"
            groups={by(neg(recent(d.posts, now)), "issue").slice(0, 5)}
            open={open}
          />
        </div>
      </div>
    </>
  );
}
function LinkGraph({ rows, open }) {
  const posts = new Map(rows.map((p) => [p.id, p]));
  const links = rows.filter((p) => posts.has(p.parentId)).slice(0, 12);
  const nodes = Array.from(
    new Set(links.flatMap((p) => [p, posts.get(p.parentId)])),
  );
  const pos = (p) => {
    const a = (nodes.indexOf(p) * Math.PI * 2) / nodes.length;
    return [240 + 170 * Math.cos(a), 120 + 88 * Math.sin(a)];
  };
  return (
    <div className="panel">
      <h3>原帖与关联评论</h3>
      {links.length ? (
        <svg className="links" viewBox="0 0 480 240">
          {links.map((p) => {
            const [x, y] = pos(p),
              [a, b] = pos(posts.get(p.parentId));
            return (
              <path
                key={p.id}
                stroke="var(--red)"
                fill="none"
                opacity=".6"
                d={`M${x} ${y} Q240 115 ${a} ${b}`}
              />
            );
          })}
          {nodes.map((p) => {
            const [x, y] = pos(p);
            return (
              <g
                key={p.id}
                style={{ cursor: "pointer" }}
                onClick={() => open("post", p)}
              >
                <circle
                  cx={x}
                  cy={y}
                  r="6"
                  fill={p.parentId ? "var(--red)" : "#5ecabd"}
                />
                <text
                  x={x}
                  y={y - 11}
                  textAnchor="middle"
                  fill="currentColor"
                  fontSize="11"
                >
                  {p.author.slice(0, 7)}
                </text>
              </g>
            );
          })}
        </svg>
      ) : (
        <p>暂无可核实的父子关联，仅按事件聚合展示。</p>
      )}
    </div>
  );
}
function War({ ctx }) {
  const { events, focusEvent, war, open } = ctx;
  const g = events.find((g) => g.key === focusEvent) || events[0];
  const [value, seek] = useState(100),
    [run, play] = useState(false);
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => seek((x) => Math.min(100, x + 2)), 360);
    return () => clearInterval(t);
  }, [run]);
  useEffect(() => {
    if (value === 100) play(false);
  }, [value]);
  useScope(
    ctx,
    g?.key || "事件回放",
    g?.list.filter(
      (p) =>
        p.time <=
        g.list.at(-1).time +
          ((g.list[0].time - g.list.at(-1).time) * value) / 100,
    ) || [],
    g?.key,
  );
  if (!g) return <p>暂无事件</p>;
  const start = g.list.at(-1).time,
    end = Math.max(start, g.list[0].time);
  const time = start + ((end - start) * value) / 100;
  const list = g.list.filter((p) => p.time <= time);
  const bins = Array.from({ length: 32 }, () => []);
  for (const p of g.list)
    bins[
      Math.min(31, Math.floor((32 * (p.time - start)) / (end - start || 1)))
    ].push(p);
  const peak = Math.max(1, ...bins.map((b) => b.length));
  const ticket = g.orders.find((o) => o.step < 3) || g.active[0];
  return (
    <>
      <section className="incident panel stack">
        <div className="bar">
          <small className="mono">
            INCIDENT　/　{g.level ? "重点关注" : "持续监测"}
          </small>
          <span className="space" />
          <select
            value={g.key}
            onChange={(e) => {
              war(e.target.value);
              seek(100);
              play(false);
            }}
          >
            {events.map((g) => (
              <option key={g.key}>{g.key}</option>
            ))}
          </select>
        </div>
        <h1>{g.key}</h1>
        <div className="bar">
          {g.tags.map((t) => (
            <span className="badge c3" key={t}>
              {t}
            </span>
          ))}
          <span>
            最近一小时负面 {g.last} 条，前一小时 {g.prior} 条 · {g.trend}
          </span>
          <span className="space" />
          <button onClick={() => open("event", g.key)}>事件详情</button>
          {(ticket || !ctx.info.verify) && (
            <button
              className="primary"
              onClick={() =>
                open(
                  "native",
                  ticket || { key: g.key, id: "event:" + crypto.randomUUID() },
                )
              }
            >
              {ticket ? "跟进处置" : "创建工单"}
            </button>
          )}
        </div>
        <small>
          10 分钟内新增负面 {g.ten} 条 · 此前 7 天每 10 分钟均值{" "}
          {g.baseline.toFixed(2)} 条 · 样本稀疏时仅供核查
        </small>
        {g.forecast != null && (
          <p>
            未来 1 小时负面提及约 {g.forecast}{" "}
            条。按最近三个小时的数量加权推算，权重依次为
            50%、30%、20%，仅供安排值班。
          </p>
        )}
        {ctx.info.verify && !ticket && (
          <small>当前为只读模式，此事件暂无可查看的工单。</small>
        )}
      </section>
      <div className="panel stack">
        <div className="bar">
          <h3>事件回放</h3>
          <span className="space" />
          <small>
            {fmt(time, true)}　累计 {list.length} 条　负面 {neg(list).length} 条
          </small>
          <button
            onClick={() => {
              if (value === 100) seek(0);
              play(!run);
            }}
          >
            {run ? "暂停回放" : "播放时间线"}
          </button>
        </div>
        <div className="hist">
          {bins.map((b, i) => (
            <button
              key={i}
              title={b.length + " 条"}
              style={{
                height: Math.max(4, (100 * b.length) / peak) + "%",
                opacity: (i * 100) / 32 <= value ? 1 : 0.25,
              }}
              disabled={!b.length}
              onClick={() => open("list", { list: b, title: g.key })}
            >
              <i style={{ height: pct(neg(b).length, b.length) }} />
            </button>
          ))}
        </div>
        <input
          aria-label="回放时间"
          type="range"
          min="0"
          max="100"
          value={value}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        <small>
          最早入库 {fmt(start, true)}　至　{fmt(end, true)} · 红色为负面 ·
          回放仅影响下方内容
        </small>
      </div>
      <div className="zcols">
        <div className="panel stack">
          <h3>关键内容 · 互动量排序</h3>
          {[...list]
            .sort((a, b) => engagement(b) - engagement(a))
            .slice(0, 7)
            .map((p) => (
              <button
                className="stream"
                key={p.id}
                onClick={() => open("post", p)}
              >
                <small>
                  {p.author}　{p.platform}　{fmt(p.time)}　{engagement(p)}{" "}
                  次互动
                </small>
                <span>{p.text}</span>
              </button>
            ))}
        </div>
        <div className="stack">
          <LinkGraph rows={list} open={open} />
          <BarChart
            groups={by(list, "platform")}
            open={open}
            title="平台分布"
          />
          <div className="panel stack">
            <h3>处置记录 · 当前</h3>
            {g.orders.length
              ? g.orders.map((o) => (
                  <button key={o.id} onClick={() => open("native", o)}>
                    {o.person} · {o.status}
                  </button>
                ))
              : "暂无已派发工单"}
            <Advisor
              ctx={ctx}
              api={api}
              rows={list}
              question={g.key + "，列出待核实信息和处理方案"}
            />
          </div>
        </div>
      </div>
    </>
  );
}
function Review({ ctx }) {
  const { data: d, open, marks, markMany } = ctx;
  const [q, edit] = useState(""),
    [filter, set] = useState("全部情绪"),
    [only, toggle] = useState(false),
    [selected, pick] = useState([]);
  const [corrections, correct] = useSetting("labels:" + ctx.info.user, {});
  const samples = useMemo(
    () =>
      d.posts.map((p) => ({
        ...p,
        labels: corrections[p.id]
          ? [{ name: corrections[p.id], evidence: "人工标注" }]
          : emotions(p),
      })),
    [d.posts, corrections],
  );
  const rows = useMemo(
    () =>
      samples.filter(
        (p) =>
          (p.text + p.author + p.model).includes(q) &&
          (filter === "全部情绪" || p.labels.some((x) => x.name === filter)),
      ),
    [samples, q, filter],
  );
  const groups = useMemo(() => duplicateGroups(rows), [rows]);
  const duplicates = groups.filter((g) => g.list.length > 1);
  const list = (only ? duplicates : groups).slice(0, 80);
  useScope(
    ctx,
    "内容复核 · 当前分组",
    list.flatMap((g) => g.list),
  );
  const ids = list.flatMap((g) => g.list.map((p) => p.id));
  return (
    <>
      <Kpis
        rows={[
          ["匹配原帖", rows.length],
          ["合并后分组", groups.length],
          ["疑似重复组", duplicates.length],
          ["已人工标注", Object.keys(corrections).length],
        ]}
      />
      <Covers key={JSON.stringify([q, filter])} rows={rows} open={open} />
      <div className="panel stack">
        <div className="bar">
          <input
            placeholder="查找内容、作者或机型"
            value={q}
            onChange={(e) => {
              edit(e.target.value);
              pick([]);
            }}
          />
          <select
            value={filter}
            onChange={(e) => {
              set(e.target.value);
              pick([]);
            }}
          >
            {["全部情绪", ...feelings].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={only}
              onChange={() => {
                toggle(!only);
                pick([]);
              }}
            />{" "}
            仅看相似内容
          </label>
          <span className="space" />
          <button onClick={() => pick(selected.length ? [] : ids)}>
            {selected.length ? "清空选择" : "选择本页"}
          </button>
          <button
            disabled={!selected.length}
            onClick={() => {
              markMany(selected);
              pick([]);
            }}
          >
            批量收藏 {selected.length || ""}
          </button>
          <button
            disabled={!selected.length}
            onClick={() =>
              open("list", {
                title: "批量内容",
                list: rows.filter((p) => selected.includes(p.id)),
              })
            }
          >
            导出所选
          </button>
        </div>
        <small>
          显示前 80 组 ·
          同链接、同文或相似文案合并预览，不删除记录。情绪按关键词提示，人工标注保存在本机账号下。
        </small>
        {list.map((g) => {
          const p = g.list[0],
            all = g.list.map((p) => p.id);
          return (
            <div key={p.id} className="reviewrow">
              <input
                aria-label="选中分组"
                type="checkbox"
                checked={all.every((id) => selected.includes(id))}
                onChange={(e) =>
                  pick(
                    e.target.checked
                      ? [...new Set([...selected, ...all])]
                      : selected.filter((id) => !all.includes(id)),
                  )
                }
              />
              <button
                className="stream"
                onClick={() =>
                  g.list.length === 1
                    ? open("post", p)
                    : open("list", { title: "相似内容复核", list: g.list })
                }
              >
                <small>
                  {p.platform}　{p.model}　
                  {g.list.length > 1
                    ? (g.similar ? "疑似相似" : "同文或同链接") +
                      " × " +
                      g.list.length
                    : ""}
                  　{marks.includes(p.id) ? "已收藏" : ""}
                </small>
                <span>{p.text}</span>
                <small className="red">
                  {p.labels
                    .map((x) => x.name + " · " + x.evidence)
                    .join("　") || "暂无情绪线索"}
                </small>
              </button>
              <select
                aria-label="人工标注"
                value={corrections[p.id] || ""}
                onChange={(e) => {
                  const next = { ...corrections };
                  if (e.target.value) next[p.id] = e.target.value;
                  else delete next[p.id];
                  correct(next);
                }}
              >
                <option value="">自动判断</option>
                {feelings.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
    </>
  );
}
function Intelligence({ ctx }) {
  const { data: d, now, open } = ctx;
  const [role, pick] = useState(0),
    [input, change] = useState(""),
    [q, search] = useState(""),
    [cut, setCut] = useState("");
  const days =
    +q.match(/(\d+)\s*天/)?.[1] ||
    (/月/.test(q) ? 30 : /今天|今日/.test(q) ? 1 : /年/.test(q) ? 365 : 7);
  const model = Array.from(new Set(d.posts.map((p) => p.model)))
    .sort((a, b) => b.length - a.length)
    .find((m) =>
      q
        .toLowerCase()
        .replaceAll(" ", "")
        .includes(m.toLowerCase().replaceAll(" ", "")),
    );
  const issue =
    d.posts.find((p) => q.includes(p.issue))?.issue ||
    (/漏水/.test(q) ? "漏水" : "");
  const platform = platforms.find((x) => q.includes(x));
  const all = d.posts.filter(
    (p) =>
      (!model || model === p.model) &&
      (!issue || p.issue.includes(issue)) &&
      (!platform || p.platform === platform) &&
      (!/只看负面/.test(q) || p.tone === "负向"),
  );
  const at = cut ? Date.parse(cut + "T00:00:00+08:00") : now;
  const start = cut ? at - days * day : now - days * day,
    end = cut ? Math.min(now, at + days * day) : now;
  const list = all.filter((p) => p.time > start && p.time <= end);
  const before = neg(
    all.filter((p) => p.time > start && p.time <= (cut ? at : now)),
  ).length;
  const after = neg(all.filter((p) => p.time > at && p.time <= end)).length;
  const tag = [model, issue, platform, "近 " + days + " 天"]
    .filter(Boolean)
    .join(" · ");
  const bad = neg(list);
  useScope(ctx, tag, list);
  const focus = by(bad, "issue")[0];
  const focusModel = by(bad, "model")[0];
  const local = focus
    ? [
        "优先抽查" +
          focus.name +
          "，对照原帖发布时间和入库时间，核对是否集中于同一作者。",
        "请研发复现" +
          focusModel.name +
          "的使用场景，核对设备批次、运行环境与固件版本，避免将提及量当作故障率。",
        "声明草稿｜我们关注到部分用户对" +
          focus.name +
          "的反馈，正在核实具体情况。欢迎通过官方服务渠道联系。",
        "私信草稿｜您好，感谢反馈。请通过官方渠道提供机型、故障出现时间及操作步骤，便于我们跟进。请勿公开个人信息。",
        "分别核对不同平台的内容数量和负面占比，平台采样量不代表市场份额。",
        "建议先由客服整理典型原帖，研发验证复现条件，公关跟进高影响力内容。",
        "优先检查短时异常、跨平台重复和互动上升信号，向原作者确认信息。",
      ][role]
    : "当前时间窗内无负面样本。";
  return (
    <>
      <div className="panel stack">
        <div className="bar">
          {roles.map((n, i) => (
            <button
              className={i === role ? "hot" : ""}
              onClick={() => pick(i)}
              key={n}
            >
              {n}
            </button>
          ))}
        </div>
        <form
          className="bar"
          onSubmit={(e) => {
            e.preventDefault();
            search(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => change(e.target.value)}
            style={{ flex: 1, minWidth: "180px" }}
            placeholder="近 30 天小红书哪些机型漏水反馈最多？"
          />
          <button className="primary">
            <Search />
            查询
          </button>
        </form>
        <div className="bar">
          <small>
            已识别条件　{tag}　{cut ? "· 前后对比" : ""}
          </small>
          <span className="space" />
          <label>
            上市或升级日期{" "}
            <input
              type="date"
              value={cut}
              onChange={(e) => setCut(e.target.value)}
              max={fmt(now, true).slice(0, 10)}
            />
          </label>
        </div>
        <small>
          本地解析机型、平台、问题和时段。核对筛选条件后可发起模型分析。日期以北京时间为准。
        </small>
      </div>
      <Kpis
        rows={[
          ["样本", list.length],
          ["负面", bad.length],
          ["健康度", score(list)],
          ["主要问题", focus?.name || "—"],
        ]}
      />
      <div className="zcols">
        <BarChart
          title="机型 · 负面数量"
          groups={by(bad, "model").slice(0, 8)}
          open={open}
        />
        <div className="panel stack">
          <h3>{roles[role]} · 本地研判</h3>
          <p>
            {focus && "「" + focus.name + "」相关负面共 " + focus.bad + " 条。"}
            {local}
          </p>
          {cut && (
            <p>
              日期前 {days} 天有 {before} 条负面，之后截至 {fmt(end)} 有 {after}{" "}
              条。样本覆盖时长可能不同，仅供对照，不能据此推断升级效果。
            </p>
          )}
          <div className="bar">
            <button onClick={() => open("list", { title: tag, list })}>
              复核原帖
            </button>
            <button onClick={() => open("report", { title: tag, list })}>
              生成简报
            </button>
            <Speak text={local} notify={ctx.notify} />
          </div>
          {ctx.info.ai ? (
            <Advisor
              key={[q, role, cut].join("|")}
              ctx={ctx}
              api={api}
              rows={list}
              question={
                roles[role] + "，" + tasks[role] + "。" + tag + "。" + q
              }
              mode="深度分析"
            />
          ) : (
            <small>
              当前使用本地规则。模型需正式版具备权限且原站已配置 DeepSeek。
            </small>
          )}
        </div>
      </div>
    </>
  );
}
function Reports({ ctx }) {
  const { data: d, now, open, notify } = ctx;
  const [n, pick] = useState(2),
    [org, edit] = useSetting("org:" + ctx.info.user, "石头科技"),
    [logo, setLogo] = useState(""),
    [scope, filter] = useState(""),
    [busy, wait] = useState(false);
  const [start, end] = period(n, now);
  const rows = d.posts.filter(
    (p) =>
      p.time > start && p.time <= end && (!scope || label(p).includes(scope)),
  );
  const title = org + " · " + periods[n];
  useScope(ctx, title + " " + scope, rows);
  const text = report(rows, d, title, start, end, now);
  const options =
    n === 5
      ? ctx.events.map((g) => g.key)
      : Array.from(new Set(d.posts.map((x) => x.model)));
  return (
    <>
      <div className="panel stack">
        <div className="bar">
          {periods.map((x, i) => (
            <button
              key={x}
              className={i === n ? "hot" : ""}
              onClick={() => {
                pick(i);
                filter("");
              }}
            >
              {x}
            </button>
          ))}
        </div>
        <div className="bar">
          <label>
            抬头{" "}
            <input
              value={org}
              maxLength={36}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <select value={scope} onChange={(e) => filter(e.target.value)}>
            <option value="">全部{n === 5 ? "事件" : "机型"}</option>
            {options.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <label className="btn">
            上传 PPT 标识
            <input
              type="file"
              hidden
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files[0];
                if (!f) return;
                if (
                  !["image/png", "image/jpeg"].includes(f.type) ||
                  f.size > 1000000
                )
                  return notify("请选择 1 MB 内的 PNG 或 JPEG");
                const file = new FileReader();
                file.onload = () => setLogo(file.result);
                file.readAsDataURL(f);
              }}
            />
          </label>
          {logo && <img width="36" height="36" alt="报告标识" src={logo} />}
        </div>
      </div>
      <div className="zcols">
        <div className="panel stack">
          <h3>报告预览</h3>
          <pre className="copy">{text}</pre>
          <div className="bar">
            <button onClick={() => open("list", { title, list: rows })}>
              查看样本
            </button>
            <Speak text={text} notify={notify} />
          </div>
        </div>
        <div className="stack">
          <div className="panel stack">
            <h3>文件导出</h3>
            <Documents list={rows} text={text} />
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                wait(true);
                try {
                  await (
                    await import("./slides")
                  ).slides(title, rows, text, logo);
                } catch {
                  notify("幻灯片生成失败，请检查标识文件");
                } finally {
                  wait(false);
                }
              }}
            >
              {busy ? "正在生成…" : "导出汇报 PPT"}
            </button>
            <small>
              晨晚报按最近的北京时间 08:00、18:00 回算。周报为近 7
              天，月报和年报从本月或本年初起算。
            </small>
          </div>
          <BarChart
            groups={by(neg(rows), "issue").slice(0, 5)}
            open={open}
            title="重点问题"
          />
        </div>
      </div>
    </>
  );
}
export function DeviceHealth({ ctx }) {
  const { now, data: d } = ctx,
    stamp = Math.floor((now + 8 * hour) / day),
    hourNow = Math.floor(now / hour);
  return (
    <div className="panel stack">
      <h3>设备运行状况 · 今日</h3>
      {!d.devices.length && <p>尚未绑定采集设备</p>}
      {d.devices.map((m) => {
        const a = d.health.find((x) => x.deviceId === m.id);
        const health = a?.info;
        const today = a?.stamp === stamp ? a : null;
        const history = Array.from(
          { length: 24 },
          (_, i) => today?.hourly?.[hourNow - 23 + i] || 0,
        );
        const max = Math.max(1, ...history);
        return (
          <section key={m.id} className="healthline">
            <div>
              <b>{m.name}</b>
              <p>
                {!m.active
                  ? "停用"
                  : m.beat && now - m.beat <= 3000 * m.frequency
                    ? "在线"
                    : "暂无心跳"}
                　
                {health
                  ? [
                      health.battery != null ? health.battery + "%" : null,
                      health.temperature != null
                        ? health.temperature + " °C"
                        : null,
                      health.network,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "未上报传感器"}
              </p>
            </div>
            <div>
              <small>入库 / 上报</small>
              <p>{today ? today.accepted + " / " + today.received : "—"}</p>
            </div>
            <div>
              <small>重复率 / 拒收</small>
              <p>
                {today
                  ? pct(today.duplicates, today.received) +
                    " / " +
                    today.rejected
                  : "—"}
              </p>
            </div>
            <div className="hist mini">
              {history.map((n, i) => (
                <i
                  key={i}
                  title={fmt((hourNow - 23 + i) * hour) + " · " + n + " 条"}
                  style={{ height: Math.max(4, (n / max) * 100) + "%" }}
                />
              ))}
            </div>
          </section>
        );
      })}
      <small>
        计数仅含服务端收到并完成处理的请求。柱状图按小时显示当日入库量，零点前留空。温度为电池温度。
      </small>
    </div>
  );
}
function Settings({ ctx }) {
  const { data: d, info, themeIndex, skin, layout, setLayout } = ctx;
  const [rate, setRate] = useSetting("price:" + info.user, 0);
  const tokens = d.audit.reduce((n, a) => n + a.tokens, 0);
  const [sound, toggle] = useSetting("sound", false);
  const [auto, alarm] = useSetting("alarm", false);
  const [multi, sync] = useSetting("multi", false);
  const [voice, speak] = useSetting("voice", false);
  const [drag, start] = useState(null);
  const labels = {
    metrics: "核心指标",
    plots: "走势与情感",
    heat: "机型热力图",
    ticker: "实时预警",
  };
  function reorder(i, j) {
    if (i === j || i === null || j < 0 || j >= 4) return;
    const next = [...layout];
    next.splice(j, 0, next.splice(i, 1)[0]);
    setLayout(next);
  }
  return (
    <>
      <Kpis
        rows={[
          ["同步用时", d.latency + " ms"],
          [
            "数据模式",
            d.version === 5
              ? d.tracked
                ? "变更索引"
                : "轮询校对"
              : "兼容读取",
          ],
          ["当次会话", info.user],
          ["模型服务", d.ai ? "已配置" : "未配置"],
        ]}
      />
      <div className="zcols">
        <div className="panel stack">
          <h3>主题与交互</h3>
          <ctx.Preferences ctx={ctx} />
          <div className="skins">
            {skins.map(([name, color], i) => (
              <button
                key={name}
                className={themeIndex === i ? "hot" : ""}
                onClick={() => skin(i)}
              >
                <i style={{ background: color }} />
                {name}
              </button>
            ))}
          </div>
          {[
            [sound, toggle, "登录与提示音"],
            [auto, alarm, "新红色预警自动进入作战室"],
            [voice, speak, "朗读新高危预警"],
            [multi, sync, "同浏览器多屏联动"],
          ].map(([value, set, name]) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={value}
                onChange={() => {
                  set(!value);
                  if (name === "登录与提示音" && !value) chime();
                }}
              />{" "}
              {name}
            </label>
          ))}
          <small>
            联动开启后，同账号打开的其他标签页同步选中的事件。正在编辑时不会切走。
          </small>
          <div className="bar">
            <button onClick={() => go(4)}>采集设备</button>
            <button onClick={() => ctx.open("quick")}>全局搜索　Ctrl K</button>
          </div>
        </div>
        <div className="panel stack">
          <h3>首页模块顺序</h3>
          {layout.map((v, i) => (
            <div
              className="bar zorder"
              draggable
              key={v}
              onDragStart={() => start(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                reorder(drag, i);
                start(null);
              }}
            >
              <b>0{i + 1}</b>
              {labels[v]}
              <span className="space" />
              <button disabled={!i} onClick={() => reorder(i, i - 1)}>
                上移
              </button>
              <button disabled={i === 3} onClick={() => reorder(i, i + 1)}>
                下移
              </button>
            </div>
          ))}
          <button onClick={() => setLayout(Object.keys(labels))}>
            恢复默认
          </button>
          <small>拖动或按按钮排序。偏好保存在本机。</small>
        </div>
      </div>
      <DeviceHealth ctx={ctx} />
      {info.role === "admin" && (
        <section className="panel stack">
          <h3>操作审计 · 最近 100 次成功请求</h3>
          <div className="bar">
            <span>研判用量　{cn(tokens)} tokens</span>
            <label>
              每百万 tokens 综合估价（元）{" "}
              <input
                type="number"
                min="0"
                value={rate}
                onChange={(e) => setRate(Math.max(0, +e.target.value))}
              />
            </label>
            <span>
              估算 {rate ? ((rate * tokens) / 1e6).toFixed(4) + " 元" : "—"}
            </span>
          </div>
          <small>
            仅计入审计范围内直接调用的模型返回用量，不含后台摘要。实际金额以供应商账单为准。
          </small>
          {d.audit.map((a, i) => (
            <div className="bar" key={i}>
              <small>{fmt(a.at, true)}</small>
              <b>{a.user}</b>
              <span>{a.op}</span>
              <span className="space" />
              <small>HTTP {a.status}</small>
            </div>
          ))}
          {!d.audit.length && <small>暂无操作记录</small>}
        </section>
      )}
    </>
  );
}
export function Studio({ ctx }) {
  const index = ctx.page - 8;
  const Body = [Live, War, Intelligence, Reports, Settings, Review][index];
  return (
    <div className="studio stack">
      <div className="znav">
        {centers.map((k, i) => {
          const Icon = icons[i];
          return (
            <button
              className={index === i ? "zactive" : ""}
              key={k}
              onClick={() => ctx.go(i + 8)}
            >
              <Icon />
              {k}
            </button>
          );
        })}
      </div>
      <div className="zheading">
        <div>
          <small className="mono">
            ZERO　/　
            {
              [
                "LIVE MONITOR",
                "INCIDENT ROOM",
                "INTELLIGENCE",
                "REPORTS",
                "CONTROL",
                "CONTENT REVIEW",
              ][index]
            }
          </small>
          <h1>{centers[index]}</h1>
        </div>
        <div className="space" />
        <button onClick={() => ctx.open("quick")}>
          <Search />
          全局搜索
        </button>
      </div>
      <Body ctx={ctx} />
    </div>
  );
}
