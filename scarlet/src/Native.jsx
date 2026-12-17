import { Intake } from "./Intake";
import { DeviceHealth } from "./Studio";
import React, { useState, useEffect } from "react";
import { send, steps, departments } from "./api";
import { fmt, levels } from "./domain";
import { ChevronRight } from "lucide-react";
function NativeSave({ ctx, op, value, children, disabled, after }) {
  const [busy, set] = useState(false);
  return (
    <button
      disabled={disabled || busy || ctx.info.manageDisabled}
      onClick={async () => {
        if (
          op === "rules" &&
          !window.confirm("确认保存以下预警规则？\n" + JSON.stringify(value))
        )
          return;
        if (
          op === "collectNow" &&
          !window.confirm(
            "确认下发采集任务 · " +
              (value === "__ROUND__" ? "全部启用关键词" : value) +
              "？",
          )
        )
          return;
        set(true);
        try {
          await send(op, value);
          after?.();
          await ctx.pull();
          ctx.notify("服务器已确认");
        } catch (e) {
          ctx.notify(e.message);
        } finally {
          set(false);
        }
      }}
    >
      {busy ? "处理中…" : children}
    </button>
  );
}
export function NativeDevices({ ctx }) {
  const d = ctx.data;
  const [rows, edit] = useState(d.keywords),
    [dirty, touch] = useState(false),
    [saving, wait] = useState(false),
    [message, msg] = useState("");
  const orig = JSON.stringify([d.keywords, d.interval, d.window]);
  const [base, setBase] = useState(orig);
  const [interval, minutes] = useState(d.interval),
    [win, windowSet] = useState(d.window);
  function change(i, p) {
    touch(true);
    edit(rows.map((k, j) => (j === i ? { ...k, ...p } : k)));
  }
  async function save() {
    if (ctx.info.manageDisabled || saving || orig !== base) return;
    if (
      !rows.length ||
      rows.length > 20 ||
      rows.some((r) => !r.text.trim() || /[|\r\n]/.test(r.text)) ||
      new Set(rows.map((r) => r.text.trim())).size !== rows.length ||
      win.startHour >= win.endHour
    ) {
      msg("检查关键词是否重复、为空或包含非法符号，并确认采集时段");
      return;
    }
    if (
      !window.confirm(
        "确认保存并下发 " +
          rows.length +
          " 个关键词的采集计划？间隔 " +
          interval +
          " 分钟。",
      )
    )
      return;
    wait(true);
    msg("");
    try {
      if (interval !== d.interval) await send("interval", interval * 60);
      if (JSON.stringify(win) !== JSON.stringify(d.window))
        await send("window", win);
      await send(
        "keywords",
        rows.map((r) => ({ ...r, text: r.text.trim() })),
      );
      touch(false);
      msg("计划已保存，设备下次心跳同步。");
      await ctx.pull();
    } catch (e) {
      msg(e.message + "。部分设置可能已保存，请刷新核对。");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!dirty) {
      edit(d.keywords);
      minutes(d.interval);
      windowSet(d.window);
      setBase(orig);
    }
  }, [orig, dirty]);
  return (
    <div className="page stack">
      <div className="headline">
        <h1>采集管理</h1>
        <span className="space" />
      </div>
      {!ctx.info.manageDisabled && <Intake ctx={ctx} />}
      <section className="panel">
        <h3>关键词轮次采集</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <fieldset
            disabled={ctx.info.manageDisabled || saving}
            className="nativeplan"
          >
            <div className="bar">
              {["间隔（分钟）", "开始（时）", "结束（时）"].map((t, i) => (
                <label key={t}>
                  {t}{" "}
                  <input
                    required
                    type="number"
                    min={[5, 0, 1][i]}
                    max={[1440, 23, 24][i]}
                    value={[interval, win.startHour, win.endHour][i]}
                    onChange={(e) => {
                      touch(true);
                      if (i === 0) minutes(+e.target.value);
                      else
                        windowSet({
                          ...win,
                          [i === 1 ? "startHour" : "endHour"]: +e.target.value,
                        });
                    }}
                  />
                </label>
              ))}
            </div>
            {rows.map((r, i) => (
              <div key={i} className="bar">
                <input
                  type="checkbox"
                  aria-label="启用"
                  checked={r.enabled}
                  onChange={(e) => change(i, { enabled: e.target.checked })}
                />
                <input
                  required
                  maxLength={40}
                  value={r.text}
                  placeholder="关键词"
                  onChange={(e) => change(i, { text: e.target.value })}
                />
                <label>
                  回看{" "}
                  <input
                    type="number"
                    min="0"
                    max="720"
                    value={r.lookbackHours}
                    onChange={(e) =>
                      change(i, { lookbackHours: +e.target.value })
                    }
                  />{" "}
                  小时
                </label>
                <button
                  type="button"
                  onClick={() => {
                    edit(rows.filter((_, j) => i !== j));
                    touch(true);
                  }}
                >
                  移除
                </button>
              </div>
            ))}
            <div className="bar">
              <button
                type="button"
                disabled={rows.length >= 20}
                onClick={() => {
                  edit([
                    ...rows,
                    {
                      text: "",
                      enabled: true,
                      lookbackHours: 168,
                      intervalMinutes: interval,
                    },
                  ]);
                  touch(true);
                }}
              >
                新增关键词
              </button>
              <button className="primary" disabled={!dirty || orig !== base}>
                保存并下发
              </button>
            </div>
          </fieldset>
        </form>
        {orig !== base && dirty && <p>配置已被其他人修改，请重新加载。</p>}
        <p>{message}</p>
        <div className="bar">
          <NativeSave
            ctx={ctx}
            op="collectNow"
            value="__ROUND__"
            disabled={dirty}
          >
            立即采集整轮
          </NativeSave>
          {d.keywords
            .filter((k) => k.enabled)
            .map((k) => (
              <NativeSave
                ctx={ctx}
                key={k.text}
                op="collectNow"
                value={k.text}
                disabled={dirty}
              >
                采集 · {k.text}
              </NativeSave>
            ))}
        </div>
      </section>
      <div className="panel scroll">
        <h3>采集设备</h3>
        <table>
          <thead>
            <tr>
              <th>设备</th>
              <th>连接</th>
              <th>任务</th>
              <th>最近心跳</th>
              <th>最近上报</th>
            </tr>
          </thead>
          <tbody>
            {d.devices.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>
                  {!m.active
                    ? "停用"
                    : !m.beat || ctx.now - m.beat > 3000 * m.frequency
                      ? "离线"
                      : "在线"}
                </td>
                <td>{m.task}</td>
                <td>{m.beat ? fmt(m.beat) : "—"}</td>
                <td>{m.received ? fmt(m.received) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          当前飞书
          {d.feishu?.configured ? "已配置" : "未配置"}，DeepSeek{" "}
          {d.ai ? "已配置" : "未配置"}。
        </p>
      </div>
      <DeviceHealth ctx={ctx} />
      <Maintenance ctx={ctx} />
    </div>
  );
}
export function NativeTickets({ ctx }) {
  const { data: d, open, sub, setSub } = ctx;
  const [level, filter] = useState(0),
    [pending, only] = useState(false);
  const rows = sub
    ? d.orders
    : d.alerts.filter(
        (a) =>
          (!level || a.level === level) && (!pending || a.status !== "已解除"),
      );
  return (
    <div className="page stack">
      <div className="headline">
        <h1>预警与工单</h1>
        <span className="space" />
        {!ctx.info.preview && <a href="/?classic=1">原版处置表</a>}
      </div>
      <div className="bar">
        {["预警列表", "工单处置", "规则配置"].map((n, i) => (
          <button
            className={sub === i ? "hot" : ""}
            key={n}
            onClick={() => setSub(i)}
          >
            {n}
          </button>
        ))}
        {!sub && (
          <>
            <select value={level} onChange={(e) => filter(+e.target.value)}>
              {["全部等级", ...levels.slice(1)].map((t, i) => (
                <option key={t} value={i}>
                  {t}
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={pending}
                onChange={(e) => only(e.target.checked)}
              />
              仅未闭环
            </label>
          </>
        )}
      </div>
      {sub === 2 ? (
        <NativeRules ctx={ctx} />
      ) : (
        <>
          {!rows.length && <p>暂无记录</p>}
          {rows.map((a) => (
            <div key={a.id} className="panel item">
              <div className="row wrap">
                {a.level && (
                  <span className={"badge c" + a.level}>{levels[a.level]}</span>
                )}
                <button
                  className="text bold"
                  onClick={() => open("event", a.key)}
                >
                  {a.key}
                </button>
                <span>{a.rule || a.dept + " · " + a.person}</span>
                <span className="space" />
                <small>{fmt(a.time, true)}</small>
              </div>
              <p>{a.note || a.detail}</p>
              <div className="row">
                <span className="tag">{a.status}</span>
                <span className="space" />
                <button onClick={() => open("native", a)}>
                  {a.status === "待确认" ? "派发工单" : "查看工单"}{" "}
                  <ChevronRight />
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
function NativeRules({ ctx }) {
  const [v, set] = useState(ctx.data.rules);
  const [baseline, setBaseline] = useState(JSON.stringify(ctx.data.rules));
  const latest = JSON.stringify(ctx.data.rules);
  const conflict = latest !== baseline && latest !== JSON.stringify(v);
  const reload = () => {
    set(ctx.data.rules);
    setBaseline(latest);
  };
  return (
    <fieldset className="panel" disabled={ctx.info.manageDisabled}>
      <h3>原站风险分级</h3>
      {["big", "burst", "word"].map((k, i) => (
        <div className="bar" key={k}>
          <label>
            <input
              type="checkbox"
              checked={v[k]}
              onChange={(e) => set({ ...v, [k]: e.target.checked })}
            />
            {["大号负面", "声量暴增", "敏感词命中"][i]}
          </label>
          {[["fans"], ["minutes", "count"], ["words"]][i].map((f) => (
            <label key={f}>
              {
                {
                  fans: "粉丝数",
                  minutes: "分钟",
                  count: "条数",
                  words: "词组",
                }[f]
              }{" "}
              <input
                type={i === 2 ? "text" : "number"}
                value={v[f]}
                onChange={(e) =>
                  set({ ...v, [f]: i === 2 ? e.target.value : +e.target.value })
                }
              />
            </label>
          ))}
          <select
            value={v.lv[i]}
            onChange={(e) =>
              set({
                ...v,
                lv: v.lv.map((l, j) => (i === j ? +e.target.value : l)),
              })
            }
          >
            {levels.slice(1).map((t, j) => (
              <option key={t} value={j}>
                {t}
              </option>
            ))}
          </select>
        </div>
      ))}
      {conflict && (
        <p role="alert">
          规则已更新，请先核对最新版本。{" "}
          <button onClick={reload}>载入最新规则</button>
        </p>
      )}
      <NativeSave
        ctx={ctx}
        op="rules"
        disabled={conflict}
        after={() => setBaseline(JSON.stringify(v))}
        value={v}
      >
        保存规则
      </NativeSave>
    </fieldset>
  );
}
export function NativeForm({ ctx, item }) {
  const [err, error] = useState(""),
    [busy, wait] = useState(false);
  const t = ctx.data.orders.find((t) => t.id === item.id);
  const next = t ? t.step + 1 : 0;
  const [expected] = useState(next);
  const src = ctx.data.posts.find((p) => p.id === item.source);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        wait(true);
        try {
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          const value = {
            ...fields,
            step: expected,
            key: item.key,
            id: item.id,
          };
          if (
            !window.confirm(
              [
                item.key,
                steps[expected],
                fields.dept + " · " + fields.person,
                fields.note,
                "确认提交此工单？",
              ].join("\n"),
            )
          )
            return;
          await send("ticket", value);
          ctx.close(true);
          ctx.go(3, 1);
          ctx.notify("工单已保存");
          await ctx.pull();
        } catch (e) {
          error(e.message);
          ctx.pull();
        } finally {
          wait(false);
        }
      }}
    >
      <h3>{item.key}</h3>
      {src && (
        <button type="button" onClick={() => ctx.open("post", src)}>
          触发原帖
        </button>
      )}
      {t?.history?.map((h, i) => (
        <div className="panel" key={i}>
          {h.dept} · {h.person}　{h.status}
          <small>
            　{fmt(h.at)} {h.operator && " · 操作人 " + h.operator}
          </small>
          <p>{h.note}</p>
        </div>
      ))}
      {next < 4 && !ctx.info.verify && (
        <>
          <label>
            责任部门
            <select name="dept" defaultValue={item.proposedDept || t?.dept}>
              {departments.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            负责人
            <input
              name="person"
              required
              maxLength="50"
              defaultValue={item.proposedPerson || t?.person}
            />
          </label>
          <label>
            处置说明
            <textarea
              name="note"
              required={next === 3}
              maxLength="1000"
              defaultValue={item.noteHint || ""}
            />
          </label>
          <button className="primary" disabled={busy || next !== expected}>
            {expected === next
              ? "提交 · " + steps[next]
              : "记录已更新，请重新打开"}
          </button>
        </>
      )}
      {err && <p role="alert">{err}</p>}
    </form>
  );
}
function Maintenance({ ctx }) {
  const { data: d } = ctx;
  const [pending, setPending] = useState(false),
    [result, setResult] = useState(""),
    [secret, reveal] = useState(null);
  const [selected, choose] = useState("");
  const current = d.devices.find((m) => m.id === selected);
  async function submit(op, value, prompt) {
    if (
      ctx.info.manageDisabled ||
      pending ||
      secret ||
      (prompt && !window.confirm(prompt))
    )
      return;
    setPending(true);
    setResult("");
    try {
      const x = await send(op, value);
      if (x.secret) reveal({ id: value.id || value, key: x.secret });
      if (op === "device") choose(value.id);
      setResult(
        op === "feishuSync"
          ? "飞书写入 " +
              x.table +
              " 条，推送 " +
              x.pushed +
              " 条，错误 " +
              x.errors.length +
              " 条"
          : op === "repairCovers"
            ? "核对 " +
              x.checked +
              " 条，补全封面 " +
              x.images +
              " 张，修正指标 " +
              x.metrics +
              " 项"
            : op === "summarizePending"
              ? "提交补全 " + x.updated + " 条"
              : "服务器已确认",
      );
      await ctx.pull();
    } catch (e) {
      setResult(e.message + "。请先核对服务器状态再重试。");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel stack">
      <h3>设备维护与数据补全</h3>
      {secret && (
        <div className="stack" role="status">
          <strong>
            {secret.id} 的设备密钥仅在本次显示，请安全保存并更新采集端
          </strong>
          <input
            readOnly
            aria-label="设备密钥"
            autoComplete="off"
            value={secret.key}
            onFocus={(e) => e.target.select()}
          />
          <button onClick={() => reveal(null)}>已保存，关闭密钥</button>
        </div>
      )}
      <fieldset
        className="nativeplan stack"
        disabled={ctx.info.manageDisabled || pending || !!secret}
      >
        <div className="bar">
          <label>
            设备{" "}
            <select value={selected} onChange={(e) => choose(e.target.value)}>
              <option value="">添加新设备</option>
              {d.devices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.id}
                </option>
              ))}
            </select>
          </label>
        </div>
        <form
          className="bar"
          key={selected + "-" + current?.frequency}
          onSubmit={(e) => {
            e.preventDefault();
            const v = Object.fromEntries(new FormData(e.currentTarget));
            v.frequency = +v.frequency;
            if (current)
              submit(
                "frequency",
                { id: selected, frequency: v.frequency },
                "确定调整 " + selected + " 的心跳间隔？",
              );
            else submit("device", v);
          }}
        >
          {!current && (
            <>
              <input
                required
                name="id"
                aria-label="设备 ID"
                placeholder="设备 ID"
                pattern="(?:[A-Za-z0-9_]|-){1,48}"
                title="1 至 48 位字母、数字、下划线或短横线"
              />
              <input
                name="name"
                aria-label="设备名称"
                placeholder="设备名称"
                required
                maxLength={60}
              />
            </>
          )}
          <label>
            心跳间隔（秒）{" "}
            <input
              type="number"
              name="frequency"
              defaultValue={current?.frequency || 60}
              required
              min="5"
              max="86400"
            />
          </label>
          <button className="primary">
            {current ? "保存间隔" : "创建设备"}
          </button>
          {current && (
            <>
              <button
                type="button"
                onClick={() =>
                  submit(
                    "toggle",
                    selected,
                    "确认" +
                      (current.active ? "停用" : "启用") +
                      "设备 " +
                      selected +
                      "？",
                  )
                }
              >
                {current.active ? "停用设备" : "启用设备"}
              </button>
              <button
                type="button"
                onClick={() =>
                  submit(
                    "rotate",
                    selected,
                    "确认轮换 " +
                      selected +
                      " 的密钥？旧密钥将立即失效，需手动更新设备。",
                  )
                }
              >
                轮换密钥
              </button>
            </>
          )}
        </form>
        <div className="bar">
          <button
            onClick={() =>
              submit(
                "repairCovers",
                null,
                "按原站逻辑尝试从来源平台修复最近 200 条记录的封面和互动数据？",
              )
            }
          >
            修复封面
          </button>
          <button
            disabled={!d.ai}
            onClick={() =>
              submit(
                "summarizePending",
                null,
                "将最近 60 条中未分析的样本提交给已配置的模型，可能产生费用。确认继续？",
              )
            }
          >
            补全 AI 摘要
          </button>
          <button
            disabled={!d.feishu?.configured}
            onClick={() =>
              submit(
                "feishuSync",
                null,
                "核对最近 300 条内容，按原配置补写飞书表格或发送群通知。确认继续？",
              )
            }
          >
            飞书补写
          </button>
        </div>
      </fieldset>
      <span role="status">
        {pending ? "正在处理，请保留当前页面…" : result}
      </span>
    </section>
  );
}
