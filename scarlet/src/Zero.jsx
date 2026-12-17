import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Mic,
  Send,
  Volume2,
  VolumeX,
  X,
  Radio,
  Maximize2,
} from "lucide-react";
import { day, fmt, pct } from "./domain";
import { neg, by } from "./insights";
import { api, send, departments } from "./api";
import { read, persist, chime, useSetting } from "./Studio";
import { speak, stopVoice, isSpeaking } from "./voice";
import { briefMessage } from "../../lib/zero-message";
import {
  investigate,
  roles,
  prompts,
  mission,
  operationalState,
  detectNotice,
} from "./intel";

export function useZero({
  snap,
  events,
  now,
  user,
  marks,
  war,
  canInterrupt,
  notify,
}) {
  const [history, remember] = useSetting("visits:" + user, []);
  const [quiet, silence] = useSetting("quiet:" + user, false);
  const [morning, auto] = useSetting("morning:" + user, false);
  const [notice, show] = useState(null),
    [thinking, think] = useState(false),
    [talking, talk] = useState(isSpeaking),
    [listening, hear] = useState(false);
  const prior = useRef(null),
    view = useRef(null);
  const m = useMemo(
    () => (snap ? mission(snap.data, events, now, marks, history) : null),
    [snap, events, now, marks, history],
  );
  function visit(key) {
    if (!key) return;
    remember(
      [
        { key, at: Date.now() },
        ...history.filter(
          (x) =>
            x.at > now - 2 * day &&
            (x.key !== key ||
              fmt(x.at, true).slice(0, 10) !== fmt(now, true).slice(0, 10)),
        ),
      ].slice(0, 100),
    );
  }
  useEffect(() => {
    const voice = (e) => talk(e.detail.speaking);
    const leave = () => {
      if (document.hidden) stopVoice();
    };
    window.addEventListener("zero-voice", voice);
    document.addEventListener("visibilitychange", leave);
    return () => {
      window.removeEventListener("zero-voice", voice);
      document.removeEventListener("visibilitychange", leave);
      stopVoice();
    };
  }, []);
  useEffect(() => {
    if (!m) return;
    const stamp = fmt(now, true).slice(0, 10),
      key = "rollcall:" + user;
    const muted = read("suppressed:" + user, {});
    const next = detectNotice(prior.current, m, now, muted);
    const first = !prior.current;
    prior.current = m;
    if (quiet || document.hidden) return;
    if (next) {
      if (next.key) {
        const clean = Object.fromEntries(
          Object.entries(muted).filter(([, v]) => now - v.at < 600000),
        );
        persist("suppressed:" + user, {
          ...clean,
          [next.key]: { at: now, level: next.level },
        });
      }
      show(next);
      if (next.level >= 3) {
        if (read("sound", false)) chime();
        if (read("voice", false) && !isSpeaking())
          speak(next.title + "。" + next.message, notify);
        if (next.level === 4 && read("alarm", false) && canInterrupt())
          war(next.key);
      }
    } else if (first && read(key, "") !== stamp) {
      persist(key, stamp);
      show({ type: "daily", title: "今日首次简报", message: m.brief });
      if (morning) speak(m.brief, notify);
    } else if (
      notice?.type === "risk" &&
      notice.id &&
      !m.active.some((a) => a.id === notice.id)
    )
      show(null);
  }, [m, quiet]);
  useEffect(() => {
    if (!notice || notice.level === 4) return;
    const id = setTimeout(
      () => show(null),
      notice.type === "daily" ? 19000 : 30000,
    );
    return () => clearTimeout(id);
  }, [notice]);
  const state = notice?.drill
    ? "危机响应"
    : listening
      ? "聆听中"
      : m
        ? operationalState(m, thinking, notice?.type === "clear")
        : "待机";
  return {
    m,
    view,
    visit,
    notice,
    show,
    quiet,
    silence,
    auto,
    morning,
    talking,
    state,
    thinking,
    think,
    listening,
    hear,
  };
}
export function Preferences({ ctx }) {
  const z = ctx.zero;
  return (
    <div className="zoptions">
      <label>
        <input
          type="checkbox"
          checked={z.quiet}
          onChange={(e) => {
            z.silence(e.target.checked);
            z.show(null);
            if (e.target.checked) stopVoice();
          }}
        />{" "}
        免打扰
      </label>
      <label>
        <input
          type="checkbox"
          disabled={z.quiet}
          checked={z.morning}
          onChange={(e) => z.auto(e.target.checked)}
        />{" "}
        每日首次登录朗读简报
      </label>
      <small>
        按北京时间每天提醒一次。免打扰会关闭零的主动弹窗、自动播报和自动跳转。红色预警仍在工作台显示。
      </small>
    </div>
  );
}
function Voice({ ctx, text }) {
  return (
    <button
      onClick={() => (ctx.zero.talking ? stopVoice() : speak(text, ctx.notify))}
    >
      {ctx.zero.talking ? <VolumeX /> : <Volume2 />}
      {ctx.zero.talking ? "停止播报" : "朗读简报"}
    </button>
  );
}

export function Sentinel({ ctx, hidden }) {
  const { zero: z, mission: m, open, page } = ctx;
  const n = z.notice;
  const g = n?.key && ctx.events.find((a) => a.key === n.key);
  const inspect = () => {
    z.show(null);
    open("assistant", {
      scope: g ? { title: g.key, key: g.key, rows: g.list } : null,
      query:
        n?.type === "device"
          ? "设备运行情况"
          : g
            ? "这个事件严重吗？"
            : "值班简报",
    });
  };
  if (hidden) return null;
  return (
    <>
      {n && !z.quiet && (
        <div
          className={"zalert " + (n.level >= 3 ? "urgent" : "")}
          role={n.level >= 3 ? "alert" : "status"}
        >
          <div className="zflex">
            <Radio />
            <b>零　/　{n.title}</b>
            <span className="space" />
            <button
              className="text"
              aria-label="收起提醒"
              onClick={() => z.show(null)}
            >
              <X />
            </button>
          </div>
          <p>
            {n.type === "daily"
              ? "24 小时入库 " +
                m.rows.length +
                " 条，负面 " +
                neg(m.rows).length +
                " 条。" +
                m.tip
              : n.message}
          </p>
          {g && (
            <small>
              10 分钟内负面 {g.ten} 条 · 近一小时 {g.last} 条 · {g.trend}
            </small>
          )}
          <div className="zflex">
            <button className="primary" onClick={inspect}>
              {g ? "查看证据" : n.type === "device" ? "检查设备" : "查看简报"}
              <ArrowUpRight />
            </button>
            {g ? (
              <button
                onClick={() => {
                  z.show(null);
                  ctx.war(g.key);
                }}
              >
                作战室
              </button>
            ) : (
              <Voice ctx={ctx} text={n.message} />
            )}
            {g && (
              <button
                onClick={() => {
                  z.show(null);
                  open("assistant", {
                    query: "生成应对方案",
                    scope: { title: g.key, key: g.key, rows: g.list },
                  });
                }}
              >
                应对方案
              </button>
            )}
            {g && (
              <button
                onClick={() => {
                  z.show(null);
                  open("assistant", {
                    query: "派发工单",
                    scope: { title: g.key, key: g.key, rows: g.list },
                  });
                }}
              >
                派工单
              </button>
            )}
          </div>
        </div>
      )}
      <button
        className={"zfloat " + (page === 6 ? "onwall" : "")}
        title={"零 · " + roles[page]}
        aria-label="唤醒零"
        onClick={() => open("assistant")}
      >
        <span className="zportrait" />
        <span>{z.talking ? "正在播报" : z.state}</span>
      </button>
    </>
  );
}

function MicButton({ ctx, fill }) {
  const current = useRef(null),
    { zero: z, notify } = ctx;
  useEffect(
    () => () => {
      const old = current.current;
      current.current = null;
      old?.abort();
      z.hear(false);
    },
    [],
  );
  const start = () => {
    if (current.current) {
      current.current.stop();
      return;
    }
    const Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Engine) {
      notify("当前浏览器不支持语音识别，请使用键盘输入");
      return;
    }
    stopVoice();
    try {
      const rec = new Engine();
      current.current = rec;
      rec.lang = "zh-CN";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        if (current.current === rec) fill(e.results[0][0].transcript);
      };
      rec.onerror = () => {
        if (current.current === rec)
          notify("没有识别到指令，请检查麦克风权限或改用文字");
      };
      rec.onend = () => {
        if (current.current === rec) {
          current.current = null;
          z.hear(false);
        }
      };
      rec.start();
      z.hear(true);
    } catch {
      current.current = null;
      z.hear(false);
      notify("语音识别不可用，请改用文字");
    }
  };
  return (
    <button
      type="button"
      aria-label={z.listening ? "停止听写" : "语音输入"}
      className={z.listening ? "hot" : ""}
      onClick={start}
    >
      <Mic />
    </button>
  );
}

function Action({ action, ctx }) {
  const { op, value, description } = action;
  const [busy, wait] = useState(false),
    [result, set] = useState("");
  const reason = ctx.info.manageDisabled
    ? "仅正式版管理员可以执行"
    : op !== "collectNow" && !ctx.data.zeroActions
      ? "需要 V6 服务端"
      : op === "briefPush" && !ctx.data.feishu?.webhook
        ? "未配置飞书群机器人"
        : "";
  const payload = op === "briefPush" ? briefMessage(value) : "";
  const submit = async () => {
    if (
      reason ||
      busy ||
      result ||
      !window.confirm(description + "\n" + payload + "\n确认执行此操作？")
    )
      return;
    wait(true);
    try {
      await send(op, value);
      set(op === "briefPush" ? "飞书已确认接收" : "服务器已确认");
      await ctx.pull();
    } catch (e) {
      set(e.message);
    } finally {
      wait(false);
    }
  };
  return (
    <section className="zconfirm">
      <strong>操作预览</strong>
      <p>{description}</p>
      {payload && <pre>{payload}</pre>}
      <div className="zflex">
        <button
          className="primary"
          disabled={!!reason || busy || !!result}
          onClick={submit}
        >
          {busy
            ? "等待确认…"
            : op === "briefPush"
              ? "确认发送飞书"
              : "确认执行"}
        </button>
        <small>{result || reason || "确认前不会提交"}</small>
      </div>
    </section>
  );
}

function Tickets({ ctx, g, question, post }) {
  const [person, edit] = useState(
    question.match(
      /(?:负责人|派给|分派给)\s*([\u4e00-\u9fa5a-zA-Z]{2,10})/,
    )?.[1] || "",
  );
  const [dept, select] = useState(
    departments.find((d) => question.includes(d)) || departments[0],
  );
  const current = g.orders.find((o) => o.step < 3) || g.active[0];
  const item = current || {
    key: g.key,
    id: post ? "post:" + post.id : "event:" + crypto.randomUUID(),
    source: post?.id,
  };
  return (
    <section className="zconfirm">
      <strong>
        {current ? "跟进处置" : "拟派工单"} · {g.key}
      </strong>
      <div className="zflex">
        <select
          aria-label="拟派部门"
          value={dept}
          onChange={(e) => select(e.target.value)}
        >
          {departments.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <input
          placeholder="负责人"
          value={person}
          onChange={(e) => edit(e.target.value)}
          maxLength={50}
        />
        <button
          className="primary"
          disabled={ctx.info.verify}
          onClick={() =>
            ctx.open("native", {
              ...item,
              proposedDept: dept,
              proposedPerson: person,
              noteHint:
                "请复核 " +
                g.key +
                " 相关反馈" +
                (post ? "，来源 " + post.id : ""),
            })
          }
        >
          核对工单
        </button>
      </div>
      <small>
        {ctx.info.verify
          ? "当前为只读模式，可预览派单内容。"
          : "在工单页复核后提交。已存在的工单将按当前步骤跟进。"}
      </small>
    </section>
  );
}
function KeyRows({ groups, ctx, ask }) {
  return groups.slice(0, 4).map((g, i) => (
    <div className="zcase" key={g.key}>
      <button className="text" onClick={() => ctx.open("event", g.key)}>
        <em>0{i + 1}</em>
        <span>
          <b>{g.key}</b>
          <small>
            近 24 小时负面 {g.today.length} 条 · {g.tags.join(" / ") || g.trend}
            {g.forecast != null ? " · 预计下小时 " + g.forecast + " 条" : ""}
          </small>
        </span>
        <ChevronRight />
      </button>
      <div className="zflex">
        <button onClick={() => ctx.war(g.key)}>作战室</button>
        <button onClick={() => ask("生成应对方案", g)}>应对方案</button>
        <button onClick={() => ask("派发工单", g)}>派工单</button>
      </div>
    </div>
  ));
}
export function ZeroPanel({ ctx, value = {}, Pic }) {
  const { zero: z, mission: m, now, open, go, notify } = ctx;
  const [input, fill] = useState(""),
    [spec, run] = useState(
      () => value.current || { query: value.query || "", scope: value.scope },
    );
  const { query, scope } = spec;
  const [tab, choose] = useState(value.tab || 0),
    [note, setNote] = useState(""),
    [pending, wait] = useState(false);
  const result = useMemo(
    () => (query ? investigate(query, ctx, scope) : null),
    [spec, m],
  );
  const rows = result?.rows ?? m.rows;
  const text = result?.message || m.brief;
  const n = m.active.filter((a) => a.status === "待确认").length;
  const panel = useRef(null);
  const seq = useRef(0);
  useEffect(
    () => () => {
      seq.current++;
      z.think(false);
    },
    [],
  );
  function changeTab(t) {
    value.tab = t;
    choose(t);
    panel.current?.closest("dialog")?.scrollTo(0, 0);
  }
  const ask = (q, g) => {
    if (!q.trim() || pending) return;
    const follow =
      result?.intent === "analysis" && result?.model && !scope?.post
        ? { title: result.title, model: result.model, rows: result.rows }
        : scope;
    const next = {
      query: q.trim(),
      scope: g ? { title: g.key, key: g.key, rows: g.list } : follow,
    };
    value.current = next;
    run(next);
    fill("");
    setNote("");
    changeTab(0);
    const item = investigate(q, ctx, next.scope);
    if (item.intent === "stage") {
      open("stage");
      return;
    }
    if (item.intent === "war" && item.groups[0]) ctx.war(item.groups[0].key);
  };
  const ppt = async () => {
    wait(true);
    z.think(true);
    try {
      await (
        await import("./slides")
      ).slides(
        (ctx.info.preview ? "演示 · " : "") +
          "管理层简报 · " +
          (result?.title || "近 24 小时"),
        rows,
        text +
          "\n" +
          m.pending.length +
          " 张待办工单。请核对相关原帖和责任人。",
      );
    } catch {
      notify("生成失败，请重试");
    } finally {
      wait(false);
      z.think(false);
    }
  };
  async function analyze() {
    const id = ++seq.current;
    const summary = {
      scope: result?.title || "近24小时",
      count: rows.length,
      negative: neg(rows).length,
      issues: by(neg(rows), "issue")
        .slice(0, 5)
        .map((g) => [g.name, g.bad]),
    };
    const task = query || prompts[ctx.page];
    if (
      !window.confirm(
        "发送以下问题和汇总统计至原站 DeepSeek，可能产生费用。\n" +
          task +
          "\n" +
          JSON.stringify(summary),
      )
    )
      return;
    wait(true);
    z.think(true);
    try {
      const out = await api("advisor", {
        mode: roles[ctx.page],
        question: task,
        summary,
      });
      if (id === seq.current) setNote(out.answer);
    } catch (e) {
      notify(e.message);
    } finally {
      if (id === seq.current) {
        wait(false);
        z.think(false);
      }
    }
  }
  const intent = result?.intent;
  const g = result?.groups[0];
  return (
    <div ref={panel} className="zdesk">
      <div className="zidentity">
        <div className="zheadshot">
          <Pic state={z.state} />
        </div>
        <div>
          <div className="zeyebrow">ZERO　 /　{z.state}</div>
          <h2>零 · {roles[ctx.page]}</h2>
          <small>
            {ctx.info.preview
              ? "模拟数据"
              : ctx.info.verify
                ? "只读模式"
                : "业务数据"}
            　{fmt(now)} 更新
          </small>
        </div>
        <button
          className="text"
          aria-label="进入全屏汇报"
          onClick={() => open("stage")}
        >
          <Maximize2 />
        </button>
      </div>
      <div className="zstats">
        {[
          ["今日入库", m.today.length],
          [
            "异常事件",
            m.priority.filter((t) => t.active.length || t.tags.length).length,
          ],
          ["待确认", n],
          ["持续跟踪", m.tracked.length],
        ].map(([name, v], i) => (
          <button
            key={name}
            onClick={() =>
              i === 0
                ? open("list", { title: name, list: m.today })
                : i === 1
                  ? changeTab(1)
                  : i === 2
                    ? go(3)
                    : ask("持续跟踪")
            }
          >
            <small>{name}</small>
            <strong>{v}</strong>
          </button>
        ))}
      </div>
      <div className="zflex ztabs">
        {["今日简报", "风险研判", "执行任务"].map((t, i) => (
          <button
            key={i}
            onClick={() => changeTab(i)}
            className={tab === i ? "chosen" : ""}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <div className="zresponse">
          <div className="zeyebrow">
            {query ? "回复　/　" + query : "值班摘要　/　过去 24 小时"}
          </div>
          {result && <b>{result.title}</b>}
          {scope && (
            <small>沿用打开面板时的样本，预警和工单显示最新状态。</small>
          )}
          <p>{text}</p>
          {result?.action && (
            <Action key={query} action={result.action} ctx={ctx} />
          )}
          {intent === "ticket" && g && (
            <Tickets
              key={g.key}
              ctx={ctx}
              g={g}
              question={query}
              post={result.post}
            />
          )}
          {intent === "device" &&
            m.devices.enabled.map((device) => {
              const health = ctx.data.health.find(
                (h) => h.deviceId === device.id,
              );
              return (
                <small key={device.id}>
                  {device.name} · {device.task || "无任务"} · 最近心跳{" "}
                  {device.beat ? fmt(device.beat) : "暂无"}
                  {health?.stamp === Math.floor((now + 28800000) / day)
                    ? " · 今日入库 " +
                      health.accepted +
                      " / 上报 " +
                      health.received
                    : ""}
                </small>
              );
            })}
          {intent === "rules" && (
            <button onClick={() => go(3, 2)}>规则配置</button>
          )}
          {["device", "collect"].includes(intent) && (
            <button onClick={() => go(4)}>查看设备和采集任务</button>
          )}
          {intent === "work" && (
            <button onClick={() => go(3, 1)}>打开工单处置</button>
          )}
          {intent === "ppt" && (
            <button className="primary" disabled={pending} onClick={ppt}>
              生成并下载管理层 PPT
            </button>
          )}
          {note && (
            <>
              <b>DeepSeek 研判 · 待核实</b>
              <p>{note}</p>
            </>
          )}
          {pending && <progress aria-label="正在处理" />}
          {query && result?.post && g && (
            <button onClick={() => ctx.open("event", g.key)}>
              查看同事件原帖与历史预警
            </button>
          )}
          <div className="zflex">
            <Voice ctx={ctx} text={note || text} />
            {!!rows.length && (
              <button
                onClick={() =>
                  open("list", {
                    title: result?.title || "过去 24 小时",
                    list: rows,
                  })
                }
              >
                查看原帖 {rows.length}
              </button>
            )}
            {result?.before && (
              <button
                onClick={() =>
                  open("list", { title: "上期原帖", list: result.before })
                }
              >
                上期原帖 {result.before.length}
              </button>
            )}
            {!!rows.length && (
              <button
                onClick={() =>
                  open("report", {
                    title: result?.title || "值班简报",
                    list: rows,
                  })
                }
              >
                生成简报
              </button>
            )}
            {ctx.info.ai && !!rows.length && (
              <button disabled={pending} onClick={analyze}>
                模型研判
              </button>
            )}
          </div>
          {!ctx.info.ai && (
            <small>
              本地规则分析 · 仅在正式版配置模型并授权后可发起深度研判
            </small>
          )}
          {result?.orders.slice(0, 8).map((t) => (
            <button
              key={t.id}
              className="linkrow"
              onClick={() => open("native", t)}
            >
              {t.key} · {t.person} · {t.status}
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : tab === 2 ? (
        <div className="ztasks">
          {[
            "检查设备心跳",
            "立即采集整轮",
            "查看预警规则",
            "发送飞书简报",
            "派发工单",
            "生成管理层 PPT",
            "昨天安排的工单处理了吗",
            "全屏汇报",
          ].map((x) => (
            <button key={x} onClick={() => ask(x)}>
              {x}
              <ArrowUpRight />
            </button>
          ))}
          {ctx.info.preview && m.top && (
            <button
              disabled={z.quiet}
              onClick={() => {
                ctx.close(true);
                z.show({
                  type: "risk",
                  key: m.top.key,
                  level: 4,
                  drill: true,
                  title: "演练 · 红色预警",
                  message: m.top.key + " · 模拟收到高危线索，请核查原帖。",
                });
              }}
            >
              演练红色预警
              <Radio />
            </button>
          )}
          <Preferences ctx={ctx} />
        </div>
      ) : (
        <div className="zresponse">
          <strong>当前优先核查</strong>
          <p>{m.tip}</p>
          <small>
            按未解除等级、异常线索和近 24
            小时负面量排序。小时预测按最近三小时加权估算。
          </small>
        </div>
      )}
      {tab !== 2 && (
        <KeyRows
          groups={tab === 1 ? m.priority : (result?.groups ?? m.priority)}
          ctx={ctx}
          ask={ask}
        />
      )}
      <div className="zcomposer">
        {scope && (
          <div className="zflex">
            <small>当前范围 · {scope.title}</small>
            <button
              disabled={pending}
              className="text"
              onClick={() => {
                value.current = { query: "" };
                run(value.current);
                changeTab(0);
                setNote("");
              }}
            >
              清除范围
            </button>
          </div>
        )}
        <div className="zchips">
          {[
            scope?.post ? "这条严重吗？" : prompts[ctx.page],
            "哪些问题可能爆发？",
            "为什么今天负面增加了？",
            "生成管理层 PPT",
          ]
            .filter((v, i, a) => a.indexOf(v) === i)
            .map((q) => (
              <button key={q} disabled={pending} onClick={() => ask(q)}>
                {q}
              </button>
            ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <MicButton ctx={ctx} fill={fill} />
          <input
            aria-label="给零的指令"
            value={input}
            maxLength={420}
            placeholder={z.listening ? "正在聆听…" : "问零，或输入操作指令…"}
            onChange={(e) => fill(e.target.value)}
          />
          <button
            className="primary"
            aria-label="提交指令"
            disabled={!input.trim() || pending}
          >
            <Send />
          </button>
        </form>
        <small>
          听写由浏览器处理，可能使用其在线服务。识别后请核对文字再提交。
        </small>
      </div>
    </div>
  );
}

export function Stage({ ctx, Pic }) {
  const { mission: m, zero: z, open, now } = ctx;
  const [mode, set] = useState(0);
  const groups = by(neg(m.rows), ["model", "issue", "platform"][mode]).slice(
    0,
    5,
  );
  return (
    <div className="zstage">
      <div className="zstageArt">
        <Pic
          state={z.state}
          mission={m}
          now={now}
          onProject={() => open("list", { title: "近 24 小时", list: m.rows })}
        />
        <b>ZERO　/　零</b>
      </div>
      <div className="zstageMain">
        <div className="zeyebrow">
          {ctx.info.preview ? "模拟数据　/　" : ""}值班情报　·　{fmt(now, true)}
          　北京时间
        </div>
        <h1>过去 24 小时</h1>
        <div className="zstats">
          {[
            ["入库", m.rows.length],
            ["负面占比", pct(neg(m.rows).length, m.rows.length)],
            ["待办工单", m.pending.length],
            ["未解除预警", m.active.length],
          ].map(([name, v], i) => (
            <button
              key={name}
              onClick={() =>
                i >= 2
                  ? ctx.go(3, i === 2 ? 1 : 0)
                  : open("list", {
                      title: name,
                      list: i ? neg(m.rows) : m.rows,
                    })
              }
            >
              <small>{name}</small>
              <strong>{v}</strong>
            </button>
          ))}
        </div>
        <p>
          {m.delta}
          {m.tip}
        </p>
        <div className="zflex">
          {["机型", "问题", "平台"].map((x, i) => (
            <button
              key={x}
              className={mode === i ? "hot" : ""}
              onClick={() => set(i)}
            >
              {x}负面
            </button>
          ))}
        </div>
        <div className="zchart">
          {groups.map((g) => (
            <button
              key={g.name}
              className="text"
              onClick={() => open("list", { title: g.name, list: g.list })}
            >
              <span>{g.name}</span>
              <i style={{ width: (g.bad / groups[0].bad) * 100 + "%" }} />
              <b>{g.bad}</b>
            </button>
          ))}
          {!groups.length && <small>本时段暂无负面样本</small>}
        </div>
        <div className="zflex">
          <Voice
            ctx={ctx}
            text={
              m.brief +
              (groups[0]
                ? "其中" + groups[0].name + "有" + groups[0].bad + "条负面。"
                : "")
            }
          />
          <button
            onClick={() =>
              ctx.open("assistant", {
                query: "生成管理层 PPT",
                scope: { title: "近 24 小时", rows: m.rows },
              })
            }
          >
            管理层 PPT
          </button>
          {m.top && (
            <button className="primary" onClick={() => ctx.war(m.top.key)}>
              进入作战室
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
