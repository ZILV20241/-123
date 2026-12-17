const API = "https://open.feishu.cn/open-apis"

const fieldDefs = [
  ["舆情标题", 1],
  ["作者", 1],
  ["平台", 1],
  ["内容类型", 1],
  ["AI主题", 1],
  ["情况说明", 1],
  ["命中关键词", 1],
  ["石头型号", 1],
  ["原帖链接", 15],
  ["发布时间", 5],
  ["采集时间", 5],
  ["风险级别", 2],
  ["点赞", 2],
  ["评论", 2],
  ["收藏", 2],
  ["转发", 2],
  ["内容ID", 1],
  ["风险等级", 3],
  ["处置状态", 3],
  ["复核结论", 3],
  ["负责人", 1],
  ["处置备注", 1],
  ["是否推群", 7],
]

export function feishuConfig(env = {}) {
  const tableReady = Boolean(env.FEISHU_APP_ID && env.FEISHU_APP_SECRET && env.FEISHU_BITABLE_APP_TOKEN && env.FEISHU_BITABLE_TABLE_ID)
  const webhookReady = Boolean(env.FEISHU_WEBHOOK_URL)
  return {configured: tableReady || webhookReady, table: tableReady, webhook: webhookReady, minRisk: Number(env.FEISHU_PUSH_MIN_RISK) >= 0 ? Number(env.FEISHU_PUSH_MIN_RISK) : 1}
}

async function jsonFetch(url, options, retry = true) {
  let response = await fetch(url, {signal:AbortSignal.timeout(8000), ...options})
  let data = await response.json().catch(() => ({}))
  if (data.code === 99991663 && retry) {
    await new Promise(resolve => setTimeout(resolve, 500))
    return jsonFetch(url, options, false)
  }
  if (!response.ok || (data.code !== undefined && data.code !== 0)) throw new Error(data.msg || `Feishu HTTP ${response.status}`)
  return data
}

export async function tenantToken(env) {
  let data = await jsonFetch(`${API}/auth/v3/tenant_access_token/internal`, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({app_id: env.FEISHU_APP_ID, app_secret: env.FEISHU_APP_SECRET}),
  })
  return data.tenant_access_token
}

async function headers(env) {
  return {Authorization: `Bearer ${await tenantToken(env)}`, "Content-Type": "application/json; charset=utf-8"}
}

export async function ensureFields(env, token) {
  let h = token ? {Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8"} : await headers(env)
  let base = `${API}/bitable/v1/apps/${env.FEISHU_BITABLE_APP_TOKEN}/tables/${env.FEISHU_BITABLE_TABLE_ID}`
  let existing = new Set()
  let pageToken = ""
  while (true) {
    let url = `${base}/fields?page_size=100${pageToken ? `&page_token=${encodeURIComponent(pageToken)}` : ""}`
    let data = await jsonFetch(url, {headers: h})
    for (let field of data.data?.items || []) existing.add(field.field_name)
    if (!data.data?.has_more) break
    pageToken = data.data?.page_token || ""
    if (!pageToken) break
  }
  for (let [name, type] of fieldDefs) {
    if (!existing.has(name)) await jsonFetch(`${base}/fields`, {method: "POST", headers: h, body: JSON.stringify({field_name: name, type})})
  }
}

function recordFields(p) {
  const timestamp = value => value ? Date.parse(value) : null
  const risk = Number.isFinite(Number(p.aiRisk)) ? Number(p.aiRisk) : Math.max(0, Number(p.mood) - 1)
  return {
    舆情标题: String(p.title || p.text || "").slice(0, 250),
    作者: String(p.author || "").slice(0, 100),
    平台: p.platform === "xhs" ? "小红书" : "抖音",
    内容类型: p.kind || "图文笔记",
    AI主题: p.aiTheme || p.issue || "待分类",
    情况说明: String(p.summary || p.text || p.title || "").slice(0, 1000),
    命中关键词: p.keyword || "",
    石头型号: p.model || "未识别",
    原帖链接: {link: p.webUrl || p.url || "", text: "查看原帖"},
    发布时间: timestamp(p.publishedAt),
    采集时间: p.at || Date.now(),
    风险级别: risk,
    点赞: Number(p.likes) || 0,
    评论: Number(p.comments) || 0,
    收藏: Number(p.favorites) || 0,
    转发: Number(p.shares) || 0,
    内容ID: p.id,
    风险等级: risk >= 2 ? "高风险" : risk === 1 ? "负面关注" : "中性",
    处置状态: risk >= 1 ? "待研判" : "已忽略",
    复核结论: risk >= 1 ? "待核实" : "不适用",
    是否推群: risk >= 1,
  }
}

async function writeRecord(env, p, token) {
  let h = {Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8"}
  let data = await jsonFetch(`${API}/bitable/v1/apps/${env.FEISHU_BITABLE_APP_TOKEN}/tables/${env.FEISHU_BITABLE_TABLE_ID}/records`, {
    method: "POST", headers: h, body: JSON.stringify({fields: recordFields(p)}),
  })
  return data.data?.record?.record_id || data.data?.record?.id || ""
}

async function webhookSign(secret, timestamp) {
  let key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${timestamp}\n${secret}`), {name: "HMAC", hash: "SHA-256"}, false, ["sign"])
  let signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new Uint8Array()))
  return btoa(String.fromCharCode(...signature))
}

function riskLabel(risk) { return risk >= 2 ? "高风险负面" : risk === 1 ? "负面关注" : "中性内容" }

export async function buildCard(p) {
  const risk = Number.isFinite(Number(p.aiRisk)) ? Number(p.aiRisk) : Math.max(0, Number(p.mood) - 1)
  const title = String(p.title || p.author || "石头科技舆情").slice(0, 80)
  const fields = [
    `**${p.aiTheme || p.issue || "待分类"}** · ${riskLabel(risk)}`,
    `**情况说明**\n${String(p.summary || p.text || title).slice(0, 180)}`,
    `作者：${p.author || "未知"}　发布时间：${p.publishedAt ? new Date(p.publishedAt).toLocaleString("zh-CN", {timeZone: "Asia/Shanghai"}) : "未知"}`,
    `关键词：${p.keyword || "未记录"}　型号：${p.model || "未识别"}　互动：赞 ${p.likes || 0} / 评 ${p.comments || 0}`,
  ]
  return {
    config: {wide_screen_mode: true},
    header: {template: risk >= 2 ? "red" : risk === 1 ? "orange" : "blue", title: {tag: "plain_text", content: `${riskLabel(risk)}｜${title}`}},
    elements: [
      {tag: "div", text: {tag: "lark_md", content: fields.join("\n\n")}},
      ...((p.webUrl || p.url) ? [{tag: "action", actions: [{tag: "button", text: {tag: "plain_text", content: "查看原帖"}, type: "primary", url: p.webUrl || p.url}]}] : []),
    ],
  }
}

async function pushCard(env, p) {
  let timestamp = String(Math.floor(Date.now() / 1000))
  let payload = {timestamp, msg_type: "interactive", card: await buildCard(p)}
  if (env.FEISHU_WEBHOOK_SECRET) payload.sign = await webhookSign(env.FEISHU_WEBHOOK_SECRET, timestamp)
  let data = await jsonFetch(env.FEISHU_WEBHOOK_URL, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)})
  return data.code === 0
}

export async function replyFeishuMessage(env, messageId, text) {
  let h = await headers(env)
  return jsonFetch(`${API}/im/v1/messages/${encodeURIComponent(messageId)}/reply`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({msg_type: "text", content: JSON.stringify({text: String(text).slice(0, 1800)})}),
  })
}

export async function syncFeishuPosts(posts, db, env = {}) {
  let config = feishuConfig(env)
  let result = {configured: config.configured, table: 0, pushed: 0, errors: []}
  if (!config.configured) return result
  let token = config.table ? await tenantToken(env) : ""
  if (config.table) {
    try { await ensureFields(env, token) } catch (error) { result.errors.push(`字段检查：${error.message}`); config.table = false }
  }
  for (let p of posts) {
    let changed = false
    if (config.table && !p.feishuRecordId) {
      try { p.feishuRecordId = await writeRecord(env, p, token); p.feishuRecordAt = Date.now(); result.table++; changed = true }
      catch (error) { result.errors.push(`${p.id} 写入表格：${error.message}`) }
    }
    let risk = Number.isFinite(Number(p.aiRisk)) ? Number(p.aiRisk) : Math.max(0, Number(p.mood) - 1)
    if (config.webhook && risk >= config.minRisk && !p.feishuPushedAt) {
      try { if (await pushCard(env, p)) { p.feishuPushedAt = Date.now(); result.pushed++; changed = true } }
      catch (error) { result.errors.push(`${p.id} 群推送：${error.message}`) }
    }
    if (changed) await db.prepare("UPDATE posts SET data=json_patch(data,?) WHERE id=?").bind(JSON.stringify({feishuRecordId:p.feishuRecordId,feishuRecordAt:p.feishuRecordAt,feishuPushedAt:p.feishuPushedAt}), p.id).run()
  }
  return result
}

// Manual, administrator-confirmed summary. Do not retry a possibly delivered message.
export async function sendZeroBrief(env,text){
 if(!env.FEISHU_WEBHOOK_URL?.startsWith("https://"))return false
 const timestamp=String(Math.floor(Date.now()/1000))
 const payload={timestamp,msg_type:"text",content:{text}}
 if(env.FEISHU_WEBHOOK_SECRET)payload.sign=await webhookSign(env.FEISHU_WEBHOOK_SECRET,timestamp)
 const response=await fetch(env.FEISHU_WEBHOOK_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)})
 const data=await response.json()
 return response.ok&&(data.code===0||data.StatusCode===0)
}
