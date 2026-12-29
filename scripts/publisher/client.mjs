import fs from 'node:fs'
import { request } from './https.mjs'
import path from 'node:path'
import os from 'node:os'
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { allowed, validFiles, endpoint } from './protocol.mjs'
export const target = JSON.parse(fs.readFileSync(new URL('./target.json', import.meta.url)))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function signingKey() {
  const file = path.join(os.homedir(), 'Library', 'Application Support', '云构发布', target.id + '.pem')
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat?.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077)
    throw Error('找不到当前账号专用的发布私钥，或文件权限异常。请查看使用说明第 09 节。')
  const key = createPrivateKey(fs.readFileSync(file))
  if (createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64') !== target.publicKey)
    throw Error('本机签名与目标站点不匹配，请恢复正确的发布私钥。')
  return key
}

export function envelope(key, site, body, bytes = Buffer.alloc(0)) {
  const msg = Buffer.from(JSON.stringify({ ...body, site, time: Date.now() }))
  const signature = sign('sha256', msg, { key, dsaEncoding: 'ieee-p1363' })
  const length = Buffer.alloc(4)
  length.writeUInt32BE(msg.length)
  return Buffer.concat([signature, length, msg, bytes])
}

export function collect(dir) {
  const files = []
  const seen = new Set()
  for (const name of fs
    .readdirSync(dir, { recursive: true })
    .map((n) => n.split(path.sep).join('/'))
    .sort()) {
    const stat = fs.lstatSync(path.join(dir, name))
    if (stat.isDirectory() && ['images', 'media'].includes(name)) continue
    if (!stat.isFile() || !allowed(name)) throw Error('发布目录包含未授权的文件 ' + name)
    const bytes = fs.readFileSync(path.join(dir, name))
    files.push([name, sha(bytes), bytes.length])
    seen.add(name)
  }
  if (!validFiles(files)) throw Error('导出不完整或单个文件超过 32 MB，未切换线上版本。')
  for (const name of fs
    .readFileSync(path.join(dir, 'app.js'), 'utf8')
    .match(/media\/[\w.-]+\.(?:webp|mp4|png|jpg|jpeg|avif)/gi) || [])
    if (!seen.has(name)) throw Error('缺少素材 ' + name)
  if (!fs.readFileSync(path.join(dir, 'index.html'), 'utf8').includes('<head>'))
    throw Error('入口页面缺少 head')
  return { files, id: sha(JSON.stringify(files)) }
}

class Permanent extends Error {}
async function retry(fn, tries = 4) {
  let last
  for (let i = 0; i < tries; i++) {
    try {
      return await fn()
    } catch (error) {
      if (error instanceof Permanent) throw error
      last = error
      if (i + 1 < tries) await wait(1000 * 2 ** i + Math.random() * 400)
    }
  }
  throw Error('无法完成线上核对，检查网络后重新双击。' + (last.cause?.code || last.message))
}
export function connect(key, send = process.platform === 'darwin' ? request : fetch) {
  const call = (body, bytes) =>
    retry(async () => {
      const res = await send(target.origin + endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: envelope(key, target.id, body, bytes),
        signal: AbortSignal.timeout(120000)
      })
      const result = await res.json().catch(() => null)
      if (res.status === 403) {
        if (result?.error === '签名无效或请求已过期')
          throw new Permanent('验签失败。请校准 Mac 的时间，并核对发布授权。')
        throw new Permanent(
          '托管入口拒绝了请求（HTTP 403）。请检查网址能否访问，若有拦截页请记录 Ray ID。可用 09 生成访客版。'
        )
      }
      if (!res.ok || !result) {
        const reason = result?.error || '发布服务返回 HTTP ' + res.status
        if (res.status >= 400 && res.status < 500 && ![408, 429].includes(res.status))
          throw new Permanent(reason)
        throw Error(reason)
      }
      return result
    })
  const status = () => call({ action: 'status' })
  async function check(id) {
    return retry(async () => {
      const url = target.origin + '/?check=' + Date.now()
      const res = await send(url, { redirect: 'error', signal: AbortSignal.timeout(35000) })
      if (!res.ok || !(await res.text()).includes('name="yungou-version" content="' + id + '"'))
        throw Error('未检测到新版首页')
      const js = await send(target.origin + '/_yg/' + id + '/app.js', {
        redirect: 'error',
        headers: { Range: 'bytes=0-63' },
        signal: AbortSignal.timeout(35000)
      })
      const bytes = await js.arrayBuffer()
      if (!js.ok || bytes.byteLength < 16 || !js.headers.get('Content-Type')?.includes('javascript'))
        throw Error('未能获取新版网页脚本')
      return id
    })
  }
  async function publish(dir, expectedRev) {
    const { files, id } = collect(dir)
    const plan = await call({ action: 'plan', files, id })
    if (plan.id !== id && expectedRev && plan.rev !== expectedRev)
      throw new Permanent('构建期间已有人更新网站。请核对版本后重试。')
    const missing = new Set(plan.missing)
    const queue = files.filter(([, hash]) => missing.delete(hash))
    let uploaded = 0
    console.log('网站包含 ' + files.length + ' 个文件，需上传 ' + queue.length + ' 个。')
    async function upload() {
      while (queue.length) {
        const [name, hash, size] = queue.shift()
        const content = fs.readFileSync(path.join(dir, name))
        if (sha(content) !== hash) throw new Permanent('导出文件在发布时发生变化，已停止。')
        const saved = await call({ action: 'upload', hash, size }, content)
        if (saved.saved !== hash) throw new Permanent('上传核对失败 ' + name)
        uploaded++
        console.log('已上传 ' + uploaded + ' 个文件 · ' + name)
      }
    }
    await Promise.all(Array.from({ length: 5 }, upload))
    if (plan.id !== id) {
      console.log('正在核对素材并切换线上版本…')
      const result = await call({ action: 'activate', files, id, rev: plan.rev })
      if (result.id !== id) throw Error('上线版本与本机版本不一致，请查看状态。')
    } else console.log('线上已有相同内容，无需重复切换。')
    await check(id)
    return id
  }
  async function rollback() {
    const before = await status()
    if (!before.previous) throw new Permanent('还没有可恢复的上一版。')
    let active
    try {
      active = await call({ action: 'rollback', rev: before.rev })
    } catch (error) {
      if ((await status()).id !== before.previous) throw error
      active = { id: before.previous }
    }
    return check(active.id)
  }
  return { status, publish, rollback, check }
}
