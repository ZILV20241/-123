import {env} from "cloudflare:workers"
import {account,bindingFor,createSession, sessionCookie, verifyPassword} from "@/lib/auth"

const json = (body, status = 200, headers = {}) => Response.json(body, {
  status,
  headers: {"Cache-Control": "no-store", ...headers},
})

export async function POST(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({error: "请求格式无效"}, 415)
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({error: "请求来源无效"}, 403)

  try {
    const {username = "", password = ""} = await request.json()
    if (!env.APP_USERNAME || !env.APP_PASSWORD_SALT || !env.APP_PASSWORD_HASH || !env.APP_SESSION_SECRET) {
      return json({error: "登录服务尚未配置"}, 503)
    }
    const user = String(username).trim()
    const validUser = account(user,env)
    const validPassword = await verifyPassword(String(password), validUser?.salt || env.APP_PASSWORD_SALT, validUser?.hash || env.APP_PASSWORD_HASH)
    if (!validUser || !validPassword) return json({error: "账号或密码错误"}, 401)

    const ttl = Math.min(7 * 24 * 60 * 60, Math.max(900, Number(env.APP_SESSION_TTL) || 12 * 60 * 60))
    const token = await createSession(user, env.APP_SESSION_SECRET, ttl, await bindingFor(validUser,env.APP_SESSION_SECRET))
    return json({ok: true, user}, 200, {"Set-Cookie": sessionCookie(token, ttl)})
  } catch {
    return json({error: "登录请求无效"}, 400)
  }
}
