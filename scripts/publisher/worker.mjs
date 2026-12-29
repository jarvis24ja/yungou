import { endpoint, allowed, validFiles, digestPattern, fileLimit } from './protocol.mjs'
const encode = (text) => new TextEncoder().encode(text)
const decode = (bytes) => new TextDecoder().decode(bytes)
const unbase64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
const hash = async (bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (c) =>
    c.toString(16).padStart(2, '0')
  ).join('')
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const reject = (status, msg) => json({ error: msg }, status)
const liveKey = 'yungou/v1/active.json'
const prefix = 'yungou/v1/objects/'
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  avif: 'image/avif',
  mp4: 'video/mp4',
  txt: 'text/plain; charset=utf-8'
}
async function current(bucket) {
  const r = await bucket.get(liveKey)
  if (!r) return { rev: 'initial', id: null, files: [] }
  return { ...(await r.json()), etag: r.etag }
}
async function missing(bucket, files) {
  // An upload that stopped halfway can be resumed without sending the same content twice.
  const pending = new Map(files.map(([, id, size]) => [id, size]))
  let cursor
  do {
    const page = await bucket.list({ prefix, cursor, limit: 1000 })
    for (const obj of page.objects) {
      const id = obj.key.slice(prefix.length)
      if (pending.get(id) === obj.size) pending.delete(id)
    }
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor && pending.size)
  return Array.from(pending.keys())
}
async function verify(request, key, site) {
  // Fixed 64-byte P-256 signature followed by the signed JSON length, JSON, and optional file bytes.
  // Read just the bounded signed header before accepting a file.
  if (!request.body || +request.headers.get('Content-Length') > fileLimit + 524360) return null
  const reader = request.body.getReader()
  const buf = new Uint8Array(524356)
  let at = 0,
    end = 68,
    extra
  while (at < end) {
    const { value, done } = await reader.read()
    if (done) return null
    const n = Math.min(value.length, buf.length - at)
    buf.set(value.subarray(0, n), at)
    at += n
    if (at >= 68) {
      end = 68 + new DataView(buf.buffer).getUint32(64)
      if (end > buf.length) return null
      if (at >= end) extra = value.subarray(n - (at - end))
    }
  }
  if (
    !(await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      buf.subarray(0, 64),
      buf.subarray(68, end)
    ))
  )
    return null
  const data = JSON.parse(decode(buf.subarray(68, end)))
  if (data.site !== site || !Number.isSafeInteger(data.time) || Math.abs(Date.now() - data.time) > 300000)
    return null
  if (data.action === 'upload') {
    if (
      !Number.isSafeInteger(data.size) ||
      data.size < 1 ||
      data.size > fileLimit ||
      !digestPattern.test(data.hash)
    )
      return null
    const bytes = new Uint8Array(data.size)
    if (extra.length > bytes.length) return null
    bytes.set(extra)
    let count = extra.length
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (count + value.length > bytes.length) return null
      bytes.set(value, count)
      count += value.length
    }
    if (count !== data.size || (await hash(bytes)) !== data.hash) return null
    return { ...data, bytes }
  }
  if (extra.length || !(await reader.read()).done) return null
  return data
}
async function publish(request, bucket, key, site) {
  const data = await verify(request, key, site).catch(() => null)
  if (!data) return reject(403, '签名无效或请求已过期')
  if (data.action === 'upload') {
    await bucket.put(prefix + data.hash, data.bytes, { sha256: data.hash })
    return json({ saved: data.hash })
  }
  const old = await current(bucket)
  if (data.action === 'status') return json({ rev: old.rev, id: old.id, previous: old.previous?.id || null })
  if (data.action === 'rollback') {
    if (!old.previous) return reject(409, '暂时没有上一版本')
  } else {
    if (
      !['plan', 'activate'].includes(data.action) ||
      !validFiles(data.files) ||
      (await hash(encode(JSON.stringify(data.files)))) !== data.id
    )
      return reject(400, '发布目录校验失败')
    if (data.action === 'plan')
      return json({ rev: old.rev, id: old.id, missing: await missing(bucket, data.files) })
    if (data.id === old.id) return json({ rev: old.rev, id: old.id })
  }
  if (data.rev !== old.rev) return reject(409, '期间已有其他版本上线，已停止本次切换')
  const next = data.action === 'rollback' ? old.previous : { id: data.id, files: data.files }
  if ((await missing(bucket, next.files)).length) return reject(409, '素材尚未传完，已保留当前版本')
  const live = {
    ...next,
    rev: crypto.randomUUID(),
    previous: old.id ? { id: old.id, files: old.files } : null
  }
  const result = await bucket.put(liveKey, JSON.stringify(live), {
    onlyIf: old.etag ? { etagMatches: old.etag } : { etagDoesNotMatch: '*' }
  })
  if (!result) return reject(409, '线上内容已变化，请重新执行')
  return json({ rev: live.rev, id: live.id })
}
function rangeOf(header, size) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/)
  if (!match || !(match[1] || match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return { start, end }
}
async function serve(request, bucket, seed) {
  let name = new URL(request.url).pathname.slice(1) || 'index.html'
  const match = name.match(/^_yg\/([0-9a-f]{64})\/(.+)$/)
  if (match) name = match[2]
  if (!allowed(name)) return new Response('Not found', { status: 404 })
  const live = await current(bucket)
  const version = match && match[1] !== live.id ? live.previous : live
  if (match && version?.id !== match[1]) return new Response('Not found', { status: 404 })
  const headers = new Headers({
    'Content-Type': types[name.split('.').pop().toLowerCase()],
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': match && name !== 'index.html' ? 'public, max-age=31536000, immutable' : 'no-store'
  })
  if (!version.id && seed[name]) {
    const stream = new Response(unbase64(seed[name])).body.pipeThrough(new DecompressionStream('gzip'))
    return new Response(request.method === 'HEAD' ? null : stream, { headers })
  }
  const entry = version.files.find(([path]) => path === name)
  if (!entry) return new Response('Not found', { status: 404 })
  const [, digest, size] = entry
  headers.set('X-Yungou-Version', version.id)
  if (name === 'index.html') {
    const html = await (await bucket.get(prefix + digest)).text()
    const tagged = html.replace(
      '<head>',
      '<head><meta name="yungou-version" content="' + version.id + '"><base href="/_yg/' + version.id + '/">'
    )
    return new Response(request.method === 'HEAD' ? null : tagged, { headers })
  }
  const range = rangeOf(request.headers.get('Range'), size)
  if (range && range.start > range.end)
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
  const length = range ? range.end - range.start + 1 : size
  headers.set('Content-Length', String(length))
  headers.set('Accept-Ranges', 'bytes')
  if (range) headers.set('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + size)
  const obj =
    request.method === 'HEAD'
      ? null
      : await bucket.get(prefix + digest, range ? { range: { offset: range.start, length } } : {})
  if (!obj && request.method !== 'HEAD') return reject(503, '资源暂时无法读取')
  return new Response(obj?.body || null, { headers, status: range ? 206 : 200 })
}
export function makeWorker(target, seed = {}) {
  let key
  return {
    async fetch(request, env) {
      try {
        if (new URL(request.url).pathname === endpoint) {
          if (request.method !== 'POST') return reject(405, '请使用发布脚本')
          key ??= crypto.subtle.importKey(
            'spki',
            unbase64(target.publicKey),
            { name: 'ECDSA', namedCurve: 'P-256' },
            false,
            ['verify']
          )
          return await publish(request, env.BUCKET, await key, target.id)
        }
        if (!['GET', 'HEAD'].includes(request.method)) return reject(405, '不支持此方法')
        return await serve(request, env.BUCKET, seed)
      } catch {
        return reject(503, '暂时无法连接站点存储，请重试')
      }
    }
  }
}
