import {env} from "cloudflare:workers"
import {replyFeishuMessage} from "@/lib/feishu"

const reply = (data, status = 200) => Response.json(data, {status, headers: {"Cache-Control": "no-store"}})

async function recentPosts(limit = 100) {
  const result = await env.DB.prepare("SELECT data FROM posts ORDER BY rowid DESC LIMIT ?").bind(limit).all()
  return result.results.map(row => JSON.parse(row.data))
}

async function answer(text) {
  let posts = await recentPosts()
  let now = Date.now(), weekAgo = now - 7 * 24 * 3600000
  let recent = posts.filter(post => post.at >= weekAgo)
  let negative = recent.filter(post => Number(post.aiRisk) >= 1)
  let command = String(text || "").replace(/@_user_\d+/g, " ").replace(/@[^\s]+/g, " ").trim()
  if (!command || /帮助|help|怎么用/i.test(command)) {
    return "我是石头舆情雷达，可以这样问我：\n1. 最近负面\n2. 舆情统计\n3. 搜索 漏水 / P30 / 售后\n4. 高风险\n数据来自最近 7 天已核验的小红书公开内容。"
  }
  if (/高风险|高危|严重/.test(command)) {
    let rows = negative.filter(post => Number(post.aiRisk) >= 2).slice(0, 5)
    return rows.length ? `最近 7 天高风险舆情 ${rows.length} 条：\n` + rows.map((p, i) => `${i + 1}. ${p.title || p.author}\n   ${p.aiTheme || "待分类"} · ${p.author} · ${p.publishedAt ? String(p.publishedAt).slice(0, 10) : "日期未知"}`).join("\n") : "最近 7 天暂时没有 AI 判定为高风险（风险级别 2）的舆情。"
  }
  if (/统计|多少|概况|汇总/.test(command)) {
    let themes = new Map()
    for (let post of negative) themes.set(post.aiTheme || post.issue || "待分类", (themes.get(post.aiTheme || post.issue || "待分类") || 0) + 1)
    let top = [...themes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => `${name} ${count} 条`).join("、")
    return `最近 7 天共记录 ${recent.length} 条，其中负面 ${negative.length} 条。\n主要主题：${top || "暂无"}\n可用“最近负面”查看最新列表。`
  }
  let search = command.replace(/^(搜索|查一下|查询|找)\s*/i, "").trim()
  let generic = /最近负面|最新负面|最近舆情|最新舆情|负面/.test(command)
  let rows = generic ? negative : (search ? posts.filter(post => [post.title, post.text, post.author, post.keyword, post.model, post.aiTheme].join(" ").toLowerCase().includes(search.toLowerCase())) : []).slice(0, 5)
  if (rows.length) {
    return `找到 ${rows.length} 条相关舆情：\n` + rows.map((p, i) => `${i + 1}. ${p.title || p.author}\n   ${p.aiTheme || "待分类"} · 风险 ${p.aiRisk ?? "-"} · ${p.author}\n   ${String(p.summary || "").slice(0, 80)}`).join("\n")
  }
  return search ? `最近 7 天没有找到包含“${search}”的已入库内容。` : "请发送“最近负面”“舆情统计”“高风险”，或者发送“搜索 漏水”这样的查询。"
}

export async function POST(req) {
  let body
  try { body = await req.json() } catch { return reply({error: "invalid json"}, 400) }
  if (body.type === "url_verification") return reply({challenge: body.challenge})
  if (body.header?.event_type === "im.message.receive_v1") {
    let message = body.event?.message || {}, sender = body.event?.sender || {}
    if (sender.sender_type === "app") return reply({ok: true})
    let text = ""
    try { text = JSON.parse(message.content || "{}").text || "" } catch {}
    let answerText = await answer(text)
    try { await replyFeishuMessage(env, message.message_id, answerText) }
    catch (error) { return reply({ok: false, error: error.message}, 500) }
  }
  return reply({ok: true})
}
