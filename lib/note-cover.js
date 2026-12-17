// Only note pages and a single still image are valid media sources.
export function xhsLink(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
    if (
      u.hostname === "xhslink.com" &&
      /^\/(?:[a-z]\/)?[\w-]+\/?$/i.test(u.pathname) &&
      !/^\/(?:shop|store|goods|mall|product)\/?$/i.test(u.pathname)
    )
      return "short";
    if (
      ["www.xiaohongshu.com", "xiaohongshu.com"].includes(u.hostname) &&
      /^\/(?:explore|discovery\/item)\/[\w-]+\/?$/.test(u.pathname)
    )
      return "note";
  } catch {}
  return "";
}

function imageUrl(raw) {
  if (!raw) return "";
  try {
    const url = new URL(raw.replace(/&amp;/g, "&"));
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !/^(?:sns-webpic|sns-na-i|sns-img|sns-video-cover)[a-z0-9-]*\.xhscdn\.com$/i.test(url.hostname) ||
      /\.(?:mp4|mov|m3u8|m4s|ts|webm|flv|mpd)(?:$|[!/?])/i.test(url.pathname)
    )
      return "";
    return url.href;
  } catch {
    return "";
  }
}

export function noteCover(html, kind, url) {
  const text = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
  const poster = [],
    meta = [],
    images = [];
  let video = kind === "短视频";
  for (const [tag] of text.matchAll(/<(?:meta|video|img)\b[^>]{1,4096}>/gi)) {
    const fields = Object.create(null);
    for (const [, key, , value] of tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs))
      fields[key.toLowerCase()] = value;
    const prop = (fields.property || fields.name || "").toLowerCase();
    if (/^<video\b/i.test(tag) && fields.poster) poster.push(fields.poster);
    if (prop === "og:type" && /^video\b/i.test(fields.content)) video = true;
    if (["og:image", "og:image:secure_url", "twitter:image"].includes(prop)) meta.push(fields.content);
    if (fields.id === "normal_note_first_img") images.push(fields.src);
  }
  const id = new URL(url).pathname.split("/").filter(Boolean).pop();
  for (const [, noteId, type] of text.matchAll(
    /"noteId"\s*:\s*"([\w-]+)"\s*,\s*"type"\s*:\s*"(normal|video)"/gi,
  )) {
    if (noteId === id && type === "video") video = true;
  }
  const first = text.match(/"imageList"\s*:\s*\[\s*\{[^\]]{0,1800}?"url"\s*:\s*"([^"]+)"/i);
  if (first) images.push(first[1]);
  const sources = video ? [...meta, ...poster] : [...meta, ...images, ...poster];
  return { video, cover: sources.map(imageUrl).find(Boolean) || "" };
}

// Enforce the database limit while streaming, even when Content-Length is absent.
export async function stillImage(response) {
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const limit = 1200000;
  if (
    !response.ok ||
    !response.body ||
    !["image/jpeg", "image/png", "image/webp"].includes(type) ||
    Number(response.headers.get("content-length")) > limit
  ) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader(),
    chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const header = String.fromCharCode(...bytes.slice(0, 12));
  const valid =
    type === "image/jpeg"
      ? header.startsWith("\xff\xd8\xff")
      : type === "image/png"
        ? header.startsWith("\x89PNG\r\n\x1a\n")
        : header.startsWith("RIFF") && header.endsWith("WEBP");
  return valid ? { type, bytes } : null;
}
