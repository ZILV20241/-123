import {env} from "cloudflare:workers"
import {readSession} from "@/lib/auth"

export async function GET(request) {
  if (import.meta.env.DEV) {
    return Response.json({authenticated: true, user: "本地管理员"}, {headers: {"Cache-Control": "no-store"}})
  }
  const session = await readSession(request, env)
  return Response.json(
    {authenticated: !!session, user: session?.sub || null, role: session?.role || null},
    {headers: {"Cache-Control": "no-store"}},
  )
}
