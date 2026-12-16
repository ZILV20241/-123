const encoder = new TextEncoder()

export const SESSION_COOKIE = "stone_radar_session"
const DEFAULT_TTL_SECONDS = 12 * 60 * 60
const PBKDF2_ITERATIONS = 210000

function bytesToBase64Url(bytes) {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "")
}

function base64UrlToBytes(value) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let difference = 0
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index]
  return difference === 0
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), {name: "HMAC", hash: "SHA-256"}, false, ["sign", "verify"])
}

async function sign(secret, value) {
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(value))
  return bytesToBase64Url(new Uint8Array(signature))
}

export async function verifyPassword(password, salt, expectedHash) {
  if (!password || !salt || !expectedHash) return false
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits(
    {name: "PBKDF2", salt: base64UrlToBytes(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256"},
    material,
    256,
  )
  return timingSafeEqual(new Uint8Array(bits), base64UrlToBytes(expectedHash))
}

export async function bindingFor(a,secret){return a.role==="admin"?null:sign(a.role+":"+a.hash,secret)}

export async function createSession(user, secret, ttlSeconds = DEFAULT_TTL_SECONDS, binding = null) {
  const now = Math.floor(Date.now() / 1000)
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify({
    sub: user, binding,
    iat: now,
    exp: now + ttlSeconds,
  })))
  return `${payload}.${await sign(secret, payload)}`
}

export async function readSession(request, env) {
  const secret = env.APP_SESSION_SECRET
  if (!secret) return null
  const raw = request.headers.get("cookie") || ""
  let token = ""
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=")
    if (name === SESSION_COOKIE) token = rest.join("=")
  }
  const [payload, signature, extra] = token.split(".")
  if (!payload || !signature || extra) return null
  const expected = await sign(secret, payload)
  const left = base64UrlToBytes(signature)
  const right = base64UrlToBytes(expected)
  if (!timingSafeEqual(left, right)) return null
  try {
    const session = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)))
    if (!session?.sub || !session.exp || session.exp <= Math.floor(Date.now() / 1000)) return null
    const current=account(session.sub,env)
    if(!current)return null
    if(current.role!=="admin" && session.binding!==await sign(current.role+":"+current.hash,secret))return null
    if(current.role==="admin"&&session.binding)return null
    return {...session,role:current.role}
  } catch {
    return null
  }
}

export function sessionCookie(token, ttlSeconds = DEFAULT_TTL_SECONDS) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ttlSeconds}`
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
}

// Team accounts are opt-in and never inherit admin privileges. Recheck every request.
export function account(user,env) {
  if(user===env.APP_USERNAME && user) return {role:"admin",salt:env.APP_PASSWORD_SALT,hash:env.APP_PASSWORD_HASH}
  if(!user||!env.RADAR_TEAM)return null
  try{
    const rows=JSON.parse(env.RADAR_TEAM)
    const a=rows.find(x=>x.user===user)
    if(!a||!["viewer","operator"].includes(a.role)||!a.salt||!a.hash||a.enabled===false)return null
    return {role:a.role,salt:a.salt,hash:a.hash}
  }catch{return null}
}
