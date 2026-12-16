import {clearSessionCookie} from "@/lib/auth"

export async function POST() {
  return new Response(null, {
    status: 204,
    headers: {"Set-Cookie": clearSessionCookie(), "Cache-Control": "no-store"},
  })
}
