import {env} from "cloudflare:workers"
import {readSession} from "@/lib/auth"

export async function GET(req) {
  if (!await readSession(req, env)) return new Response("Unauthorized", {status: 401})
  let id = new URL(req.url).searchParams.get("id") || ""
  if (!id || id.length > 180) return new Response("Not found", {status: 404})
  let row = await env.DB.prepare("SELECT data FROM records WHERE id=?").bind("cover:" + id).first()
  let value = row?.data || ""
  let match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(value)
  if (!match) return new Response("Not found", {status: 404})
  let binary = atob(match[2])
  let bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  return new Response(bytes, {headers: {"Content-Type": match[1], "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}})
}
