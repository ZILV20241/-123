import { themeCounts } from "../../lib/review-theme.js";
import { verify, api } from "./api";
import { NativeDevices, NativeTickets, NativeForm } from "./Native";
import {
  Quality,
  Cockpit,
  Patrol,
  Life,
  Analyse,
  Waterfall,
  Documents,
  Speak,
  Pulse,
} from "./Ops";
import { Orbit, ChartColumn, SunMoon, ScanEye } from "lucide-react";
import { Eyelids } from "./Eyelids";
import { Hair } from "./Hair.jsx";
import React, {
  useState,
  useEffect,
  useContext,
  createContext,
  useRef,
} from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Layers3,
  Library,
  ShieldAlert,
  RadioTower,
  Bell,
  Download,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Activity,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
  ArrowRight,
  ScanLine,
  X,
  LogOut,
  RefreshCw,
  Search,
  TriangleAlert,
  Expand,
  Minimize2,
  Bookmark,
  AudioLines,
} from "lucide-react";
import {
  aggregate,
  matrix,
  issues,
  levels,
  platforms,
  tones,
  fmt,
  day,
  hour,
  pct,
  label,
  cn,
} from "./domain";
import { toCsv, downloadTextFile } from "./export";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "./style.css";
import "./v3.css";
import { Studio, Quick, Warm, read, useSetting, skins, chime } from "./Studio";
import { risks } from "./analysis";
import { PanelsTopLeft, FileText, Palette, Settings2 } from "lucide-react";
import "./studio.css";
import { useZero, ZeroPanel, Sentinel, Stage, Preferences } from "./Zero";
import { roles } from "./intel";
import { Expression, Projection } from "./Persona";
import { useScope } from "./useScope";
import "./zero.css";
const preview = import.meta.env.MODE === "sandbox";
const applySkin = (i) => {
  if (!Number.isInteger(i) || !skins[i]) i = 0;
  const root = document.documentElement;
  root.dataset.skin = String(i);
  root.style.setProperty("--red", skins[i][1]);
  root.style.setProperty("--hue", skins[i][2] + "deg");
};
applySkin(read("skin", 0));

const CT = createContext(null),
  useRadar = () => useContext(CT);
const tabs = [
    "态势总览",
    "事件中心",
    "内容库",
    "预警与工单",
    "采集管理",
    "产品质量",
    "驾驶舱",
  ],
  icons = [
    LayoutDashboard,
    Layers3,
    Library,
    ShieldAlert,
    RadioTower,
    ChartColumn,
    Orbit,
  ];
const routes = [
  "overview",
  "events",
  "content",
  "alerts",
  "collection",
  "quality",
  "cockpit",
  "pulse",
  "live",
  "incident",
  "intelligence",
  "reports",
  "settings",
  "review",
];
const ranges = ["今日", "近 24 小时", "近 7 天", "近 14 天", "全部时间"];
const colors = ["#65dec1", "#adb6c6", "#ff344b"];
const unique = (list) => [...new Set(list)];
const dash = "—";
const inRange = (p, r, now) =>
  p.time <= now &&
  [
    fmt(p.time, true).slice(0, 10) === fmt(now, true).slice(0, 10),
    now - p.time < day,
    now - p.time < 7 * day,
    now - p.time < 14 * day,
    true,
  ][r];
const rank = (d, key) =>
  Math.max(
    0,
    ...d.alerts
      .filter((a) => a.key === key && a.status !== "已解除")
      .map((a) => a.level),
  );
function csv(name, headers, rows) {
  downloadTextFile(
    "数研-" + name + ".csv",
    toCsv(headers, rows),
    "text/csv;charset=utf-8",
  );
}
function readStore(storage, key, fallback) {
  try {
    return window[storage].getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function putStore(storage, key, value) {
  try {
    if (value === null) window[storage].removeItem(key);
    else window[storage].setItem(key, value);
  } catch {
    /* Browser storage can be disabled. */
  }
}
function readMarks(user) {
  try {
    const m = JSON.parse(readStore("localStorage", "marks:" + user, "[]"));
    return Array.isArray(m) ? m : [];
  } catch {
    return [];
  }
}
function Brand() {
  return (
    <div className="brand">
      <img alt="" src={import.meta.env.BASE_URL + "eye.svg"} />
      <div>
        数研<small>STONE RADAR</small>
      </div>
    </div>
  );
}
function Pic({
  intro = false,
  opening = false,
  state = "待机",
  mission,
  now,
  onProject,
  onFace,
}) {
  return (
    <div
      data-mood={state}
      className={"pic " + (intro ? "intro" : "")}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty(
          "--x",
          ((e.clientX - r.x) / r.width - 0.5) * -10 + "px",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.style.setProperty("--x", "0px")}
    >
      <div className="art">
        <img alt="" src={import.meta.env.BASE_URL + "artwork/zero-open.webp"} />
        <Expression state={state} />
        <Eyelids opening={opening} />
        <Hair />
        {onFace && (
          <button
            className="ztouch"
            aria-label="点击角色提问"
            onClick={onFace}
          />
        )}
        {mission && (
          <Projection rows={mission.rows} now={now} onClick={onProject} />
        )}
        <div className="earLight" />
        <div className="eyeLight l1" />
        <div className="eyeLight l2" />
        <div className="specks" />
        <div className="holo">
          <i />
        </div>
      </div>
      <div className="rain" />
    </div>
  );
}
function Login({ init }) {
  const [opening, start] = useState(
    () =>
      !readStore("localStorage", "played", "") &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    putStore("localStorage", "played", "1");
    const timer = setTimeout(() => start(false), 2550);
    return () => clearTimeout(timer);
  }, []);
  const [visible, eye] = useState(false),
    [err, error] = useState(""),
    [loading, busy] = useState(false);
  async function login(e) {
    e.preventDefault();
    busy(true);
    error("");
    try {
      chime();
      await api(
        "login",
        preview ? {} : Object.fromEntries(new FormData(e.currentTarget)),
      );
      const next = await init();
      if (!next?.auth)
        error("登录会话没有保存，请使用 HTTPS 并允许本站 Cookie。");
    } catch (ex) {
      error(ex.message);
    } finally {
      busy(false);
    }
  }
  return (
    <main className={"login " + (opening ? "boot" : "")}>
      <Pic intro={opening} opening={opening} />
      {opening && (
        <button className="skip" onClick={() => start(false)}>
          跳过开场 <ChevronRight />
        </button>
      )}
      <header>
        <Brand />
        <span className="mono">BRAND RISK INTELLIGENCE</span>
      </header>
      <section>
        <div className="kicker">
          <i /> STONE RADAR &nbsp; / &nbsp; 06
        </div>
        <h1>
          舆情监测<span>工作台</span>
        </h1>
        <p>
          石头科技 &nbsp; / &nbsp;
          {preview
            ? "合成数据 · 个人预览"
            : verify
              ? "原站账号 · 只读验收"
              : "私有工作空间"}
        </p>
        {preview ? (
          <div className="stack">
            <button
              className="primary enter"
              disabled={loading}
              onClick={login}
            >
              一键进入演示 <ArrowRight />
            </button>
            {err && <p role="alert">{err}</p>}
          </div>
        ) : (
          <form onSubmit={(e) => login(e)}>
            <label>
              账号
              <div className="field">
                <UserRound />
                <input
                  required
                  name="user"
                  autoComplete="username"
                  placeholder="请输入账号"
                />
              </div>
            </label>
            <label>
              密码
              <div className="field">
                <LockKeyhole />
                <input
                  name="password"
                  required
                  autoComplete="current-password"
                  type={visible ? "text" : "password"}
                  placeholder="请输入密码"
                />
                <button
                  type="button"
                  aria-label="显示或隐藏密码"
                  onClick={() => eye(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
            {err && <div role="alert">{err}</div>}
            <button className="primary enter" disabled={loading}>
              {loading ? "正在验证…" : "进入工作台"} <ArrowRight />
            </button>
          </form>
        )}
      </section>
      <div className="loginzero">
        ZERO <b>// 零</b>
      </div>
      <div className="foot mono">STONE RADAR &nbsp; / &nbsp; ZERO V6.0</div>
    </main>
  );
}
function Select({ value, set, options, aria = "筛选", num = false }) {
  return (
    <label className="sel">
      <select
        aria-label={aria}
        value={value}
        onChange={(e) => set(num ? Number(e.target.value) : e.target.value)}
      >
        {options.map((o, i) => (
          <option key={o} value={num ? i : o}>
            {o}
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
function Badge({ n }) {
  return <span className={"badge c" + n}>{levels[n]}</span>;
}
function Panel({ title, extra, children, cls = "" }) {
  return (
    <section className={"panel " + cls}>
      <div className="title">
        <h3>
          <i />
          {title}
        </h3>
        {extra}
      </div>
      {children}
    </section>
  );
}
function Seg({ options, value, set }) {
  return (
    <div className="seg">
      {options.map((o, i) => (
        <button
          key={o}
          className={value === i ? "active" : ""}
          onClick={() => set(i)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}
function Empty({ text = "暂无匹配数据" }) {
  return (
    <div className="empty">
      <ScanLine />
      {text}
    </div>
  );
}
function Source({ p }) {
  return (
    <span
      className={"source " + (p === "抖音" ? "dou" : "")}
      aria-hidden="true"
    >
      {p === "抖音" ? "♪" : "小红书"}
    </span>
  );
}
function Count({ value }) {
  const [count, show] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const start = performance.now(),
      initial = current.current;
    if (initial === value) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = value;
      show(value);
      return;
    }
    let frame;
    const tick = (now) => {
      const t = Math.max(0, Math.min(1, (now - start) / 420));
      current.current = Math.round(
        initial + (value - initial) * (1 - (1 - t) ** 3),
      );
      show(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return cn(count);
}
function Banner() {
  const { selected: g, open, zero, mission, now, page } = useRadar();
  const status = zero.talking ? "正在播报" : zero.state;
  return (
    <aside>
      <Pic
        state={zero.state}
        mission={mission}
        now={now}
        onProject={() => open("stage")}
        onFace={() => open("assistant")}
      />
      <div className="cross" />
      <button
        className="live"
        data-state={status}
        onClick={() => open("assistant")}
      >
        <em /> {status}
      </button>
      <div className="brief">
        <button
          className="zero text"
          title="向零提问"
          onClick={() => open("assistant")}
        >
          ZERO <b>零</b>
          <i />
          <span />
          {Array.from({ length: 22 }, (_, i) => (
            <u
              key={i}
              style={{
                height:
                  (Math.sin(i * 2) * 8 + 12) * (i < 6 ? i / 6 + 0.3 : 1) + "px",
                animationDelay: i * 0.09 + "s",
              }}
            />
          ))}
        </button>
        <button className="text zcall" onClick={() => open("assistant")}>
          {roles[page]} · 向零提问 <ArrowUpRight />
        </button>
        <strong>{g?.key || "近 7 天监测"}</strong>
        <p>
          近 7 天有 <b>{g?.neg || 0}</b> 条负面提及
        </p>
        <div className="row">
          <button
            className="primary"
            onClick={() =>
              open("list", {
                list: g?.list || [],
                title: g?.key || "近 7 天负面内容",
              })
            }
          >
            查看原帖 <ArrowUpRight />
          </button>
          <button onClick={() => open(g ? "event" : "assistant", g?.key)}>
            {g ? "进入事件" : "查看简报"} <ChevronRight />
          </button>
        </div>
      </div>
    </aside>
  );
}
function Spark({ items, color }) {
  const max = Math.max(1, ...items);
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none">
      <polyline
        points={items
          .map(
            (n, i) =>
              (i * 100) / (items.length - 1) + "," + (30 - (n * 27) / max),
          )
          .join(" ")}
        fill="none"
        stroke={color}
        strokeWidth="1.7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function bins(list, start, end, size = 32) {
  const a = Array(size).fill(0);
  for (const p of list) {
    let i = Math.floor(((p.time - start) / (end - start)) * size);
    if (i >= 0 && i < size) a[i]++;
  }
  return a;
}
function Trend({ data, start, end }) {
  const { open } = useRadar();
  const [hover, over] = useState(null);
  const n = 36,
    groups = platforms.map((k) =>
      bins(
        data.filter((p) => p.platform === k),
        start,
        end,
        n,
      ),
    );
  const max = Math.max(4, Math.ceil(Math.max(...groups.flat()) / 4) * 4);
  const x = (i) => (i * 600) / (n - 1),
    y = (v) => 158 - (148 * v) / max;
  const focus = hover ?? groups[0].indexOf(Math.max(...groups[0]));
  const at = (i) => start + ((end - start) * i) / n,
    stamp = (i) =>
      fmt(at(i)).slice(...(end - start > day + 60000 ? [0, 5] : [6]));
  const pick = (e) =>
    Math.max(
      0,
      Math.min(
        n - 1,
        Math.round(
          ((e.clientX - e.currentTarget.getBoundingClientRect().x) /
            e.currentTarget.clientWidth) *
            (n - 1),
        ),
      ),
    );
  return (
    <Panel
      cls="trend"
      title="声量趋势"
      extra={
        <div className="legend">
          {" "}
          <span>小红书</span>
          <span>抖音</span>
        </div>
      }
    >
      <div
        className="plot"
        onPointerMove={(e) => over(pick(e))}
        onPointerLeave={() => over(null)}
        onClick={(e) => {
          const i = pick(e);
          open("list", {
            title: fmt(at(i)) + " 至 " + fmt(at(i + 1)),
            list: data.filter((p) => p.time >= at(i) && p.time < at(i + 1)),
          });
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <small key={i} style={{ top: y((i * max) / 4) / 1.6 + "%" }}>
            {(i * max) / 4}
          </small>
        ))}
        <svg preserveAspectRatio="none" viewBox="0 0 600 160">
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={"M0 " + y((i * max) / 4) + "h600"}
              stroke="#44454b"
              strokeDasharray="3 4"
            />
          ))}
          {groups.map((a, j) => {
            const points = a.map((v, i) => x(i) + "," + y(v)).join(" ");
            const c = j ? "var(--secondary)" : "var(--red)";
            return (
              <g key={j}>
                <defs>
                  <linearGradient id={"fill" + j} x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor={c} stopOpacity=".48" />
                    <stop offset="1" stopColor={c} stopOpacity="0" />
                  </linearGradient>
                </defs>
                <polygon
                  points={"0,158 " + points + " 600,158"}
                  fill={"url(#fill" + j + ")"}
                />
                <polyline
                  className="draw"
                  points={points}
                  stroke={c}
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                />
                {a.map((v, i) => (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={focus === i ? 4 : 1.7}
                    fill="#fff"
                    stroke={c}
                  />
                ))}
              </g>
            );
          })}
          <path
            stroke="#ffffff77"
            strokeDasharray="4 4"
            d={"M" + x(focus) + " 0v158"}
          />
        </svg>
        <div className="tick">
          {[0, 5, 10, 15, 20, 25, 30, 35].map((i) => (
            <span key={i}>{stamp(i)}</span>
          ))}
        </div>
        <div
          className="tip"
          style={{
            left: Math.min(73, Math.max(1, (focus * 100) / 35 - 9)) + "%",
          }}
        >
          {stamp(focus)} <b>{groups[0][focus]}</b> /{" "}
          <span>{groups[1][focus]}</span>
        </div>
      </div>
    </Panel>
  );
}
function Overview() {
  const {
    data: d,
    range: r,
    setRange,
    open,
    now,
    go,
    war,
    layout,
  } = useRadar();
  const list = d.posts.filter((p) => inRange(p, r, now));
  const interval = Math.max(1, Math.round(Number(d.interval) || 0));
  const cadence =
    interval >= 60 && interval % 60 === 0
      ? `每 ${interval / 60} 小时采集`
      : `每 ${interval} 分钟采集`;
  const start = [
      Math.floor((now + 8 * hour) / day) * day - 8 * hour,
      now - day,
      now - 7 * day,
      now - 14 * day,
      Math.min(d.posts.at(-1)?.time || now - day, now - hour),
    ][r],
    end = now + 1;
  const counts = tones.map((t) => list.filter((p) => p.tone === t)),
    total = list.length;
  const a = (counts[0].length / (total || 1)) * 100,
    b = a + (counts[1].length / (total || 1)) * 100;
  const latest = d.alerts
    .filter((a) => a.status !== "已解除")
    .sort((a, b) => b.level - a.level)[0];
  return (
    <div
      className="overview"
      style={{
        "--rows": layout
          .map(
            (x) =>
              ({
                metrics: "minmax(100px,16fr)",
                plots: "minmax(205px,31fr)",
                heat: "minmax(201px,33fr)",
                ticker: "minmax(46px,6.6fr)",
              })[x],
          )
          .join(" "),
        ...Object.fromEntries(layout.map((x, i) => ["--o-" + x, i + 1])),
      }}
    >
      <div className="headline">
        <h1>石头科技</h1>
        <span className="tag">
          {preview ? "演示数据" : verify ? "只读验收" : "正式数据"}
        </span>
        <small>
          <RefreshCw />
          {cadence}
        </small>
        <span className="space" />
        <button className="insight" onClick={() => go(7)}>
          <ScanEye />
          态势研判
        </button>
        <Select options={ranges} num set={setRange} value={r} aria="总览时间" />
        <button onClick={() => open("report", { list, title: ranges[r] })}>
          <Download />
          导出报告
        </button>
      </div>
      <div className="panel metrics">
        {[
          list,
          ...platforms.map((t) => list.filter((p) => p.platform === t)),
          counts[2],
        ].map((group, i) => {
          const name = ["总声量", "小红书声量", "抖音声量", "负面占比"][i];
          return (
            <button
              key={i}
              onClick={() =>
                open("list", { title: name + " · " + ranges[r], list: group })
              }
            >
              <span>
                {i === 0 ? (
                  <Layers3 />
                ) : i === 3 ? (
                  <TriangleAlert />
                ) : (
                  <Source p={platforms[i - 1]} />
                )}
                {name}
              </span>
              <strong>
                {i === 3 ? (
                  pct(group.length, total)
                ) : (
                  <Count value={group.length} />
                )}
              </strong>
              <Spark
                items={bins(group, start, end, 20)}
                color={
                  i === 2
                    ? "var(--secondary)"
                    : i === 3
                      ? "#ff3348"
                      : "var(--red)"
                }
              />
            </button>
          );
        })}
      </div>
      <div className="plots">
        <Trend data={list} start={start} end={end} />
        <Panel title="情感分布" cls="mood">
          <div className="moodbody">
            <div
              className="donut"
              style={{
                background: total
                  ? "conic-gradient(" +
                    colors[0] +
                    " " +
                    a +
                    "%, " +
                    colors[1] +
                    " " +
                    a +
                    "% " +
                    b +
                    "%, " +
                    colors[2] +
                    " " +
                    b +
                    "%)"
                  : "#303038",
              }}
            >
              <div>
                {cn(total)}
                <small>总声量</small>
              </div>
            </div>
            <div>
              {counts.map((g, i) => (
                <button
                  key={i}
                  onClick={() =>
                    open("list", { title: tones[i] + "内容", list: g })
                  }
                >
                  <u style={{ background: colors[i] }} />
                  {tones[i]} <b>{pct(g.length, total)}</b>
                </button>
              ))}
            </div>
          </div>
        </Panel>
      </div>
      <Panel
        title="机型 × 问题"
        cls="heat"
        extra={
          <>
            <small>近 7 天负面提及</small>
            <span className="space" />
            <button className="text" onClick={() => go(1, 1)}>
              全部机型 <ArrowUpRight />
            </button>
          </>
        }
      >
        <Heat compact />
      </Panel>
      <button
        className="ticker panel"
        onClick={() => (latest ? open("native", latest) : go(8))}
      >
        <Activity />
        <strong>实时预警</strong>
        {latest ? (
          <>
            <Badge n={latest.level} />
            <span>{latest.key}</span>
            <small>{latest.rule}</small>
          </>
        ) : (
          <span>暂无待处置预警</span>
        )}
        <span className="space" />
        <small>预警与工单</small>
        <ArrowRight />
      </button>
    </div>
  );
}
function Heat({ compact = false }) {
  const { heat, selected, setSelected, open } = useRadar();
  if (!heat.length) return <Empty text="近 7 天暂无负面提及" />;
  const rows = unique(heat.map((g) => g.model)),
    cols = unique([...issues, ...heat.map((g) => g.issue)]);
  const top = heat[0].neg;
  const show = compact ? rows.slice(0, 4) : rows;
  const titles = compact
    ? unique([...heat.slice(0, 2).map((g) => g.issue), ...cols]).slice(0, 6)
    : cols;
  return (
    <div className="scroll">
      <table className="matrix">
        <thead>
          <tr>
            <th>机型</th>
            {titles.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {show.map((m) => (
            <tr key={m}>
              <th>{m}</th>
              {titles.map((k) => {
                const g = heat.find((g) => g.model === m && g.issue === k);
                return (
                  <td key={k}>
                    <button
                      disabled={!g}
                      style={{
                        background: g
                          ? "rgba(238,24,47," +
                            (0.05 + 0.66 * Math.pow(g.neg / top, 1.6)) +
                            ")"
                          : "",
                      }}
                      className={g && selected === g ? "picked" : ""}
                      onClick={() => {
                        setSelected(g.key);
                        open("list", {
                          title: g.key + " · 近 7 天负面",
                          list: g.list,
                          key: g.key,
                        });
                      }}
                      title={g ? "上期 " + g.before + " 条，点击查阅原文" : ""}
                    >
                      {g?.neg || dash}
                      {!compact &&
                        g?.before > 0 &&
                        g.neg >= 1.4 * g.before &&
                        " ▲"}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Page({ title, tools, children }) {
  return (
    <div className="page">
      <div className="headline">
        <h1>
          <i />
          {title}
        </h1>
        <span className="space" />
        {tools}
      </div>
      {children}
    </div>
  );
}
function Filter({ q, set, placeholder = "搜索机型、问题或内容" }) {
  return (
    <div className="filter">
      <Search />
      <input
        aria-label="搜索"
        placeholder={placeholder}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
function Pager({ size, n, set }) {
  return size > 12 ? (
    <div className="pager">
      <small>共 {size} 条</small>
      <button disabled={!n} onClick={() => set(n - 1)}>
        上一页
      </button>
      {n + 1} / {Math.ceil(size / 12)}
      <button disabled={size <= (n + 1) * 12} onClick={() => set(n + 1)}>
        下一页
      </button>
    </div>
  ) : null;
}
function Events() {
  const ctx = useRadar();
  const { data: d, open, sub, setSub, range, setRange, now } = ctx;
  const [q, set] = useState(""),
    [level, filter] = useState("全部风险"),
    [n, page] = useState(0);
  const all = d.posts.filter((p) => inRange(p, range, now));
  const groups = aggregate(all).filter(
    (g) =>
      g.key.toLowerCase().includes(q.trim().toLowerCase()) &&
      (level === "全部风险" || levels[rank(d, g.key)] === level),
  );
  useScope(
    ctx,
    "当前事件 · " + ranges[range],
    groups.flatMap((g) => g.list),
  );
  useEffect(() => page(0), [q, range, level]);
  return (
    <Page
      title="事件中心"
      tools={
        <button
          onClick={() =>
            csv(
              "事件",
              ["事件名称", "风险", "声量", "负面占比", "点赞量", "最近发布"],
              groups.map((g) => [
                g.key,
                levels[rank(d, g.key)],
                g.list.length,
                pct(g.neg, g.list.length),
                g.engagement,
                fmt(g.list[0].time, true),
              ]),
            )
          }
        >
          <Download />
          导出事件
        </button>
      }
    >
      <div className="bar">
        <Seg options={["事件列表", "机型 × 问题"]} value={sub} set={setSub} />
        {!sub && (
          <>
            <Filter q={q} set={set} />
            <Select
              options={["全部风险", ...levels]}
              value={level}
              set={filter}
            />
            <Select options={ranges} value={range} set={setRange} num />
          </>
        )}
      </div>
      {sub ? (
        <Panel title="机型 × 问题">
          <p>近 7 天负面提及数 · ▲ 较前 7 天增长至少 40%，点击数字查看原帖。</p>
          <Heat />
        </Panel>
      ) : (
        <div className="panel scroll">
          <table>
            <thead>
              <tr>
                {[
                  "事件名称",
                  "风险等级",
                  "声量",
                  "负面占比",
                  "点赞量",
                  "最近发布",
                  "24h 趋势",
                  "",
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.slice(n * 12, n * 12 + 12).map((g) => (
                <tr key={g.key}>
                  <td>
                    <button
                      className="text"
                      onClick={() => open("event", g.key)}
                    >
                      {g.key}
                    </button>
                  </td>
                  <td>
                    <Badge n={rank(d, g.key)} />
                  </td>
                  <td>{g.list.length}</td>
                  <td>{pct(g.neg, g.list.length)}</td>
                  <td>{cn(g.engagement)}</td>
                  <td>{fmt(g.list[0].time)}</td>
                  <td>
                    <Spark
                      items={bins(
                        d.posts.filter((p) => label(p) === g.key),
                        now - day,
                        now + 1,
                        15,
                      )}
                      color="#ff465c"
                    />
                  </td>
                  <td>
                    <button
                      className="text"
                      onClick={() => open("event", g.key)}
                    >
                      研判 <ChevronRight />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!groups.length && <Empty />}
          <Pager n={n} size={groups.length} set={page} />
        </div>
      )}
    </Page>
  );
}
function exportPosts(posts) {
  csv(
    "内容",
    [
      "发布时间",
      "入库时间",
      "事件",
      "平台",
      "作者",
      "情感",
      "类型",
      "主题",
      "正文",
      "点赞",
      "原帖",
    ],
    posts.map((p) => [
      fmt(p.published || p.time, true),
      fmt(p.collected, true),
      label(p),
      p.platform,
      p.author,
      p.tone,
      p.kind,
      p.theme,
      p.text,
      p.likes,
      p.url,
    ]),
  );
}
function Posts({ list }) {
  const { open, marks, mark } = useRadar();
  const [n, page] = useState(0);
  useEffect(() => page(0), [list.length, list[0]?.id]);
  return list.length ? (
    <>
      <div className="posts">
        {list.slice(n * 12, n * 12 + 12).map((p) => (
          <article key={p.id}>
            <div className="row">
              <Source p={p.platform} />
              {p.author}
              <small>
                {fmt(p.time)} · {p.kind}
              </small>
              <span className="space" />
              <span style={{ color: colors[tones.indexOf(p.tone)] }}>
                {p.tone}
              </span>
              <button
                className="text"
                aria-label="收藏"
                onClick={() => mark(p.id)}
              >
                <Bookmark fill={marks.includes(p.id) ? "#ff3454" : "none"} />
              </button>
            </div>
            {p.platform === "小红书" && p.kind === "视频" && p.media && (
              <button className="note-poster" aria-label="查看视频笔记封面和原文" onClick={() => open("post", p)}>
                <img src={p.media} alt="视频笔记封面" loading="lazy" />
                <span>视频封面</span>
              </button>
            )}
            <button className="snippet" onClick={() => open("post", p)}>
              {p.text}
            </button>
            <small>
              <span className="content-theme">{p.theme}</span> {label(p)}　·　
              {cn(p.likes)} 赞
            </small>
          </article>
        ))}
      </div>
      <Pager size={list.length} n={n} set={page} />
    </>
  ) : (
    <Empty />
  );
}
function PostTable({ list }) {
  const { open, marks, mark } = useRadar();
  const [n, page] = useState(0);
  useEffect(() => page(0), [list.length, list[0]?.id]);
  if (!list.length) return <Empty />;
  return (
    <div className="panel scroll">
      <table>
        <thead>
          <tr>
            {[
              "内容摘要",
              "平台",
              "情感",
              "主题",
              "作者",
              "发布时间",
              "入库时间",
              "点赞",
              "收藏",
            ].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.slice(n * 12, n * 12 + 12).map((p) => (
            <tr key={p.id}>
              <td>
                <button
                  className="text summary"
                  onClick={() => open("post", p)}
                >
                  {p.text}
                </button>
              </td>
              <td>{p.platform}</td>
              <td style={{ color: colors[tones.indexOf(p.tone)] }}>{p.tone}</td>
              <td>{p.theme}</td>
              <td>{p.author}</td>
              <td>{fmt(p.time)}</td>
              <td>{fmt(p.collected)}</td>
              <td>{cn(p.likes)}</td>
              <td>
                <button
                  className="text"
                  aria-label="收藏"
                  onClick={() => mark(p.id)}
                >
                  <Bookmark fill={marks.includes(p.id) ? "#ff3454" : "none"} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pager size={list.length} n={n} set={page} />
    </div>
  );
}

function Content() {
  const ctx = useRadar();
  const [view, switchView] = useState(0);
  const { data: d, marks, now } = useRadar();
  const [q, set] = useState(""),
    [plat, platform] = useState("全部平台"),
    [tone, feel] = useState("全部情感"),
    [kind, type] = useState("全部类型"),
    [theme, setTheme] = useState(""),
    [star, only] = useState(false),
    [r, range] = useState(2),
    [batch, choose] = useState(null);
  const filtered = d.posts
    .map((p) => ({ ...p, time: p.published }))
    .sort((a, b) => b.time - a.time)
    .filter(
      (p) =>
        inRange(p, r, now) &&
        (!star || marks.includes(p.id)) &&
        [plat, tone, kind].every(
          (x, i) =>
            x.startsWith("全部") || x === [p.platform, p.tone, p.kind][i],
        ) &&
        [p.author, p.text, label(p)]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    );
  const start = Math.floor(now / hour) * hour - 23 * hour;
  const base =
    batch === null
      ? filtered
      : filtered.filter(
          (p) => Math.floor((p.collected - start) / hour) === batch,
        );
  const counts = themeCounts(base, (p) => p.theme);
  const matchesTheme = (p) => p.theme === theme;
  const list = theme ? filtered.filter(matchesTheme) : filtered;
  const bars = bins(
    list.map((p) => ({ time: p.collected })),
    start,
    start + day,
    24,
  );
  const part = batch === null ? list : theme ? base.filter(matchesTheme) : base;
  useScope(
    ctx,
    ["内容库", ranges[r], plat, tone, theme].filter(Boolean).join(" · "),
    part,
  );
  return (
    <Page
      title="内容库"
      tools={
        <>
          <button onClick={() => exportPosts(part)}>
            <Download />
            导出内容
          </button>
        </>
      }
    >
      <div className="bar content-filters">
        <Filter q={q} set={set} />
        {[
          [plat, platform, ["全部平台", ...platforms]],
          [tone, feel, ["全部情感", ...tones]],
          [
            kind,
            type,
            ["全部类型", "图文", "视频", "深度测评", "评论", "转发"],
          ],
        ].map(([v, s, opts]) => (
          <Select key={opts[0]} options={opts} value={v} set={s} />
        ))}
        <label className="sel topic-select">
          <select
            aria-label="舆情主题"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          >
            <option value="">全部主题（{base.length}）</option>
            {theme && !counts.some(([name]) => name === theme) && (
              <option value={theme}>{theme}（0）</option>
            )}
            {counts.map(([name, count]) => (
              <option key={name} value={name}>
                {name}（{count}）
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <Select options={ranges} value={r} set={range} num />
        <button className={star ? "hot" : ""} onClick={() => only(!star)}>
          <Bookmark />
          收藏
        </button>
      </div>
      <Panel title="每小时入库" extra={<small>近 24 小时 · 北京时间</small>}>
        <div className="bars">
          {bars.map((n, i) => (
            <button
              key={i}
              title={fmt(start + i * hour) + " · " + n + " 条"}
              onClick={() => choose(i === batch ? null : i)}
              className={i === batch ? "hot" : ""}
            >
              <span>{n || ""}</span>
              <div
                style={{ height: 3 + (58 * n) / Math.max(...bars, 1) + "px" }}
              />
              <small>{fmt(start + i * hour).slice(6, 8)}</small>
            </button>
          ))}
        </div>
      </Panel>
      <div className="bar">
        <Seg
          options={["图文卡片", "表格明细", "瀑布流", "沉浸巡查"]}
          value={view}
          set={switchView}
        />
        <h3>监测内容 · {part.length}</h3>
        {batch !== null && (
          <button onClick={() => choose(null)}>
            {fmt(start + batch * hour)} <X />
          </button>
        )}
        <small>
          负面 {part.filter((p) => p.tone === tones[2]).length}　视频{" "}
          {part.filter((p) => p.kind === "视频").length}
        </small>
      </div>
      {view === 3 ? (
        <Patrol ctx={ctx} rows={part} api={api} />
      ) : view === 2 ? (
        <Waterfall rows={part} ctx={ctx} />
      ) : view ? (
        <PostTable list={part} />
      ) : (
        <Posts list={part} />
      )}
    </Page>
  );
}
function Report({ list, title }) {
  const { now, open, notify } = useRadar();
  const groups = aggregate(list)
    .sort((a, b) => b.neg - a.neg)
    .filter((g) => g.neg)
    .slice(0, 5);
  const top = (field) => {
    const totals = new Map();
    for (const p of list)
      if (p.tone === "负向")
        totals.set(p[field], (totals.get(p[field]) || 0) + 1);
    const pair = [...totals].sort((a, b) => b[1] - a[1])[0];
    return pair ? pair[0] + "（" + pair[1] + " 条）" : "暂无";
  };

  const text = [
    "数研  /  石头科技舆情简报",
    title +
      " · " +
      fmt(now, true) +
      " 北京时间 · " +
      (preview ? "演示数据" : verify ? "只读验收" : "正式数据"),
    "",
    "共 " +
      list.length +
      " 条内容，负面占比 " +
      pct(list.filter((p) => p.tone === tones[2]).length, list.length),
    ...platforms.map(
      (k) => k + " " + list.filter((p) => p.platform === k).length + " 条",
    ),
    "",
    "负面提及最多的机型 · " + top("model"),
    "负面提及最多的问题 · " + top("issue"),
    "",
    "负面提及最多的事件",
    ...groups.map(
      (g, i) =>
        i +
        1 +
        ". " +
        g.key +
        "　" +
        g.neg +
        " 条负面 / 共 " +
        g.list.length +
        " 条",
    ),
    groups.length ? "" : "暂无负面提及",
    "",
    "按内容 ID 去重统计。",
  ].join("\n");
  return (
    <>
      <pre>{text}</pre>
      <Speak text={text} notify={notify} />
      <Documents text={text} list={list} />
      <div className="bar">
        <button
          className="primary"
          onClick={() =>
            downloadTextFile("数研-" + title + ".txt", "\uFEFF" + text)
          }
        >
          <Download />
          下载简报
        </button>
        <button onClick={() => exportPosts(list)}>导出明细 CSV</button>
      </div>
      {groups.map((g) => (
        <button
          key={g.key}
          className="linkrow"
          onClick={() =>
            open("list", {
              list: g.list.filter((p) => p.tone === "负向"),
              title: g.key,
            })
          }
        >
          {g.key} · {g.neg} 条负面 <ArrowUpRight />
        </button>
      ))}
    </>
  );
}
function Sheet({ kind, val }) {
  const ctx = useRadar();
  const { open, data: d } = useRadar();
  const p = val;
  if (kind === "quick") return <Quick ctx={ctx} />;
  if (kind === "brief") {
    const ids = new Set(p.ids),
      list = d.posts.filter((post) => ids.has(post.id));
    return (
      <>
        <h2>
          {p.name} · {fmt(p.time, true)}
        </h2>
        <p>{p.text}</p>
        <Speak text={p.text} notify={ctx.notify} />
        <Documents
          list={list}
          text={
            p.name +
            " · " +
            fmt(p.time, true) +
            "\n" +
            (preview ? "演示数据" : verify ? "只读验收" : "正式数据") +
            "\n" +
            p.text
          }
        />
        <button onClick={() => open("list", { title: p.name, list })}>
          查看关联内容
        </button>
      </>
    );
  }
  if (kind === "native" || kind === "direct")
    return (
      <NativeForm
        ctx={ctx}
        item={
          kind === "direct"
            ? {
                ...p,
                id: "post:" + p.id,
                source: p.id,
                noteHint: "来源 " + p.id,
              }
            : p
        }
      />
    );
  if (kind === "assistant")
    return <ZeroPanel ctx={ctx} value={val} Pic={Pic} />;
  if (kind === "stage") return <Stage ctx={ctx} Pic={Pic} />;
  if (kind === "report") return <Report {...val} />;
  if (kind === "list")
    return (
      <>
        <div className="bar">
          <b>
            {p.title} · {p.list.length} 条
          </b>
          <span className="space" />
          {p.key && (
            <button onClick={() => open("event", p.key)}>进入事件</button>
          )}
          <button onClick={() => exportPosts(p.list)}>导出 CSV</button>
        </div>
        <Posts list={p.list} />
      </>
    );
  if (kind === "post")
    return (
      <>
        <div className="row">
          <Source p={p.platform} />
          {p.author} · {p.kind} <span className="space" />
          {p.tone}
        </div>
        <p>
          {fmt(p.published || p.time, true)} 发布　{fmt(p.collected, true)} 入库
        </p>
        {p.platform === "小红书" && p.kind === "视频" &&
          (p.media ? (
            <img className="detail-poster" src={p.media} alt="视频笔记封面" />
          ) : (
            <small>暂无可用封面 · 已保留视频笔记信息</small>
          ))}
        <pre>{p.text}</pre>
        <p>{p.likes} 赞</p>
        <Analyse p={p} ctx={ctx} api={api} />
        <div className="bar">
          <button onClick={() => open("event", label(p))}>
            {label(p)} <ChevronRight />
          </button>
        </div>
      </>
    );
  if (kind === "event") {
    const g = aggregate(d.posts.filter((x) => label(x) === p))[0];
    if (!g) return <Empty />;
    return (
      <>
        <h2>{p}</h2>
        <div className="bar">
          <Badge n={rank(d, p)} />
          <span>
            全部时间 · {g.list.length} 条 · 负面 {pct(g.neg, g.list.length)}
          </span>
        </div>
        <div className="bar">
          <button onClick={() => ctx.war(p)}>进入作战室</button>
          {!ctx.info.verify && (
            <button
              className="primary"
              onClick={() =>
                open("native", {
                  key: p,
                  id: "event:" + crypto.randomUUID(),
                })
              }
            >
              <Bell />
              创建工单
            </button>
          )}
          <button onClick={() => exportPosts(g.list)}>导出原帖</button>
        </div>
        {d.alerts
          .filter((a) => a.key === p)
          .map((a) => (
            <button
              className="linkrow"
              key={a.id}
              onClick={() => {
                open("native", a);
              }}
            >
              {a.rule} · {a.status}
              <ChevronRight />
            </button>
          ))}
        <Life rows={g.list} open={open} />
        <Posts list={g.list} />
      </>
    );
  }
  return null;
}
function Drawer({ item, message }) {
  const { close, open } = useRadar(),
    ref = useRef();
  useEffect(() => {
    let el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    ref.current.scrollTop = 0;
  }, [item]);
  return (
    <dialog
      data-kind={item.kind}
      ref={ref}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientX < ref.current.getBoundingClientRect().left
        )
          close(true);
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="title">
        <h3>
          <i />
          {
            {
              quick: "全局搜索　/　Ctrl K",
              assistant: "ZERO　/　智能指挥",
              stage: "ZERO　/　全屏汇报",
              report: "舆情简报",
              list: "关联原帖",
              post: "原帖详情",
              event: "事件研判",
              direct: "原帖转工单",
              native: "工单处置",
              brief: "自动简报",
            }[item.kind]
          }
        </h3>
        <span className="space" />
        {["post", "event", "list", "report", "brief"].includes(item.kind) && (
          <button className="text" onClick={() => open("assistant")}>
            <AudioLines />
            问零
          </button>
        )}
        <button onClick={() => close()} className="text">
          返回
        </button>
        <button aria-label="关闭" onClick={() => close(true)}>
          <X />
        </button>
      </div>
      <Sheet {...item} /> {message && <p role="alert">{message}</p>}
    </dialog>
  );
}
function Dispatch({ hidden }) {
  return <Sentinel ctx={useRadar()} hidden={hidden} />;
}
function Workspace({ info, init, logout }) {
  const [theme, themeSet] = useState(
    readStore("localStorage", "theme", "自动"),
  );

  const [warm, progress] = useState(null),
    [focusEvent, focusOn] = useState(""),
    [themeIndex, setSkin] = useSetting("skin", 0),
    [layout, setLayout] = useSetting("layout:" + info.user, [
      "metrics",
      "plots",
      "heat",
      "ticker",
    ]),
    [undo, undoSet] = useState(null);
  const active = useRef(),
    channel = useRef(null);
  const skin = (i) => {
    applySkin(i);
    setSkin(i);
  };
  const canInterrupt = () =>
    !document.querySelector(
      "dialog[open],:focus:is(input,textarea,select),.nativeplan,.studio input:focus",
    );
  function war(key, remote = false) {
    focusOn(key);
    go(9);
    if (!remote && read("multi", false)) channel.current?.postMessage({ key });
  }
  useEffect(() => {
    const hot = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) open("quick");
      }
    };
    window.addEventListener("keydown", hot);
    if (window.BroadcastChannel) {
      channel.current = new BroadcastChannel("zero-" + info.user);
      channel.current.onmessage = (e) => {
        if (
          read("multi", false) &&
          canInterrupt() &&
          typeof e.data?.key === "string"
        )
          war(e.data.key, true);
      };
    }
    return () => {
      channel.current?.close();
      window.removeEventListener("keydown", hot);
    };
  }, [info.user]);

  const [snap, update] = useState(null),
    [now, time] = useState(Date.now()),
    [msg, notify] = useState(""),
    [range, setRange] = useState(0),
    [page, tab] = useState(Math.max(0, routes.indexOf(location.hash.slice(1)))),
    [sub, setSub] = useState(0),
    [stack, change] = useState([]),
    [focus, setSelected] = useState(""),
    [menu, toggle] = useState(false),
    [wide, width] = useState(
      readStore("localStorage", "mode", "normal") === "wide",
    ),
    [marks, save] = useState(() => readMarks(info.user));
  const events = React.useMemo(
    () => (snap ? risks(snap.data, now) : []),
    [snap, now],
  );
  const zero = useZero({
    snap,
    events,
    now,
    user: info.user,
    marks,
    war,
    canInterrupt,
    notify,
  });
  const timer = useRef(),
    rev = useRef(-1);
  function accept(x) {
    if (x.data && x.rev >= rev.current) {
      rev.current = x.rev;
      update(x);
    }
    time(Date.now());
  }
  function fail(e) {
    if (e.status === 401) {
      update(null);
      change([]);
      init();
    } else notify(e.message);
  }
  async function pull() {
    try {
      accept(await api("state", progress));
    } catch (e) {
      fail(e);
    }
  }
  useEffect(() => {
    active.current = true;
    pull().finally(() => {
      active.current = false;
    });
    const poll = () => {
      if (document.hidden || active.current) return;
      active.current = true;
      pull().finally(() => {
        active.current = false;
      });
    };
    const id = setInterval(poll, 15000);
    document.addEventListener("visibilitychange", poll);
    const move = () => {
      tab(Math.max(0, routes.indexOf(location.hash.slice(1))));
      change([]);
      toggle(false);
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", move);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", poll);
      removeEventListener("hashchange", move);
    };
  }, []);
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(""), 3500);
    return () => clearTimeout(timer.current);
  }, [msg]);
  function go(i, j = 0) {
    if (zero.notice?.type === "daily") zero.show(null);
    tab(i);
    setSub(j);
    location.hash = routes[i];
    toggle(false);
    change([]);
    window.scrollTo(0, 0);
  }
  function open(kind, val) {
    toggle(false);
    if (kind === "event") zero.visit(val);
    if (kind === "post") zero.visit(label(val));
    if (kind === "assistant" || kind === "stage") zero.show(null);
    if (kind === "assistant" && !val) {
      const item = stack.at(-1),
        p = item?.val;
      let scope = zero.view.current;
      if (page === 0 && focus && selected?.key === focus)
        scope = { title: "热力图 · " + focus, key: focus, rows: selected.list };
      if (item?.kind === "post")
        scope = {
          title: p.author + " · " + label(p),
          key: label(p),
          rows: [p],
          post: p,
        };
      else if (item?.kind === "event")
        scope = {
          title: p,
          key: p,
          rows: events.find((g) => g.key === p)?.list || [],
        };
      else if (item?.kind === "brief")
        scope = {
          title: p.name,
          rows: snap.data.posts.filter((x) => p.ids.includes(x.id)),
        };
      else if (p?.list) scope = { title: p.title || "当前原帖", rows: p.list };
      val = {
        scope,
        query: scope?.post
          ? "这条严重吗？"
          : scope
            ? "分析当前样本"
            : page === 4
              ? "检查设备心跳"
              : page === 3
                ? "待办工单"
                : "",
      };
    }
    change((old) => [...old, { kind, val }]);
  }
  function close(all = false) {
    change((old) => (all ? [] : old.slice(0, -1)));
  }
  function mark(id) {
    let next = marks.includes(id)
      ? marks.filter((m) => m !== id)
      : [...marks, id];
    save(next);
    putStore("localStorage", "marks:" + info.user, JSON.stringify(next));
  }
  function markMany(ids) {
    const next = [...new Set([...marks, ...ids])];
    undoSet(marks);
    save(next);
    putStore("localStorage", "marks:" + info.user, JSON.stringify(next));
    notify("已收藏 " + (next.length - marks.length) + " 条");
  }
  if (!snap && warm && !msg) return <Warm state={warm} />;
  if (!snap)
    return (
      <div className="loading">
        {msg || "正在加载工作空间…"}
        <button onClick={pull}>刷新</button>
      </div>
    );
  const data = snap.data,
    heat = matrix(data.posts, now),
    selected = heat.find((g) => g.key === focus) || heat[0];
  const critical = data.alerts.some(
    (a) => a.level === 4 && a.status !== "已解除",
  );
  const PageBody =
    [
      Overview,
      Events,
      Content,
      NativeTickets,
      NativeDevices,
      Quality,
      Cockpit,
      Pulse,
    ][page] || Studio;
  const night =
    theme === "夜间" ||
    (theme === "自动" &&
      [0, 1, 2, 3, 4, 5, 6, 19, 20, 21, 22, 23].includes(
        new Date(now + 8 * hour).getUTCHours(),
      ));

  return (
    <CT.Provider
      value={{
        data,
        now,
        open,
        close,
        range,
        setRange,
        page,
        sub,
        setSub,
        go,
        info: {
          ...info,
          preview,
          verify: verify || info.role === "viewer",
          manageDisabled: verify || info.role !== "admin",
          ai: data.ai && !verify && info.role !== "viewer",
        },
        zero,
        mission: zero.m,
        Preferences,
        events,
        focusEvent,
        war,
        layout,
        setLayout,
        themeIndex,
        skin,
        markMany,
        pull,
        heat,
        selected,
        setSelected,
        marks,
        mark,
        notify,
        critical,
      }}
    >
      <div
        className={
          "shell " +
          (night ? "night " : "") +
          (page === 6 ? "screen " : "") +
          (wide || page === 6 || page >= 8 ? "wide " : "") +
          (critical ? "crisis" : "")
        }
      >
        <header>
          <button className="text" onClick={() => go(0)}>
            <Brand />
          </button>
          <nav>
            {tabs.map((t, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={t}
                  onClick={() => go(i)}
                  className={page === i ? "on" : ""}
                >
                  <Icon />
                  {t}
                </button>
              );
            })}
            <button
              onClick={() => go(8)}
              className={page >= 8 ? "on launch" : "launch"}
            >
              <PanelsTopLeft />
              工作中心
            </button>
          </nav>
          <div className="tools">
            <button
              title="全局搜索 · Ctrl K"
              aria-label="全局搜索"
              onClick={() => open("quick")}
            >
              <Search />
            </button>
            <button
              title="主题与设置"
              aria-label="主题与设置"
              onClick={() => go(12)}
            >
              <Palette />
            </button>
            <button
              aria-label="零 · 数据助手"
              title="零 · 数据助手"
              onClick={() => open("assistant")}
            >
              <AudioLines />
            </button>
            <button aria-label="预警" onClick={() => go(3)}>
              <Bell />
              {data.alerts.some((a) => a.status === "待确认") && <em />}
            </button>
            <button onClick={() => toggle(!menu)} aria-label="账号菜单">
              <span className="avatar zero-avatar">
                <img
                  src={import.meta.env.BASE_URL + "artwork/zero-avatar.webp"}
                  alt=""
                />
              </span>
              <span>
                {preview
                  ? "演示"
                  : verify
                    ? "只读验收"
                    : { viewer: "只读", operator: "处置员", admin: "管理员" }[
                        info.role
                      ]}
              </span>
              <ChevronDown />
            </button>
          </div>
          {menu && (
            <div className="menu">
              <small>
                {info.user} ·{" "}
                {preview ? "演示数据" : verify ? "只读验收" : "正式数据"}
              </small>
              <button
                onClick={() => {
                  putStore("localStorage", "mode", wide ? "normal" : "wide");
                  width(!wide);
                  toggle(false);
                }}
              >
                {wide ? <Minimize2 /> : <Expand />}
                {wide ? "显示角色" : "专注模式"}
              </button>
              <button
                onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen();
                  else
                    document.documentElement
                      .requestFullscreen?.()
                      .catch(() => notify("当前设备无法全屏"));
                  toggle(false);
                }}
              >
                <Expand />
                切换全屏
              </button>
              <button onClick={() => go(7)}>
                <ScanEye />
                态势研判
              </button>
              <button onClick={() => go(9)}>
                <ShieldAlert />
                危机作战室
              </button>
              <button onClick={() => go(11)}>
                <FileText />
                报告中心
              </button>
              <button onClick={() => go(12)}>
                <Settings2 />
                系统管理
              </button>
              <button
                onClick={() => {
                  const next =
                    theme === "自动"
                      ? "日间"
                      : theme === "日间"
                        ? "夜间"
                        : "自动";
                  themeSet(next);
                  putStore("localStorage", "theme", next);
                }}
              >
                <SunMoon />
                主题 · {theme}
              </button>
              <button onClick={logout}>
                <LogOut />
                退出登录
              </button>
            </div>
          )}
        </header>
        <main>
          {critical && page !== 6 && page !== 9 && (
            <button
              className="alarm"
              onClick={() =>
                war(
                  data.alerts.find(
                    (a) => a.level === 4 && a.status !== "已解除",
                  ).key,
                )
              }
            >
              <ShieldAlert />
              红色危机 · 请查看未解除预警 <ArrowRight />
            </button>
          )}
          <ContentPage Component={PageBody} />
        </main>
        {!wide && page !== 6 && page < 8 && <Banner />}
        <Dispatch hidden={!!stack.length || menu} />
        {msg && !stack.length && (
          <div className="toast" role="status">
            {msg}
            {msg.startsWith("已收藏") && undo && (
              <button
                onClick={() => {
                  save(undo);
                  putStore(
                    "localStorage",
                    "marks:" + info.user,
                    JSON.stringify(undo),
                  );
                  undoSet(null);
                  notify("已撤销");
                }}
              >
                撤销
              </button>
            )}
          </div>
        )}
        {stack.length > 0 && <Drawer item={stack.at(-1)} message={msg} />}
      </div>
    </CT.Provider>
  );
}
function ContentPage({ Component }) {
  const ctx = useRadar();
  return <Component ctx={ctx} api={api} />;
}
function App() {
  const [info, set] = useState(null),
    [err, error] = useState("");
  async function init() {
    try {
      const next = await api("info");
      set(next);
      error("");
      return next;
    } catch {
      error("服务暂时不可用");
    }
  }
  useEffect(() => {
    init();
  }, []);
  if (!info)
    return (
      <div className="loading">
        <Brand />
        {err && <button onClick={init}>{err} · 重试</button>}
      </div>
    );
  return info.auth ? (
    <Workspace
      info={info}
      init={init}
      logout={async () => {
        try {
          await api("logout", {});
          location.hash = "";
          set({ auth: false });
        } catch {
          window.alert("退出失败，请检查网络后重试。");
        }
      }}
    />
  ) : (
    <Login init={init} />
  );
}
createRoot(document.getElementById("root")).render(<App />);
