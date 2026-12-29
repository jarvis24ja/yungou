import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { endpoint, required } from '../scripts/publisher/protocol.mjs'
import { makeWorker } from '../scripts/publisher/worker.mjs'

const digest = (data) => createHash('sha256').update(data).digest('hex')
const video = Buffer.from('0123456789')

class MemoryBucket {
  objects = new Map()
  sequence = 0

  async put(key, data, { onlyIf, sha256 } = {}) {
    if (onlyIf && this.beforeWrite) {
      const pause = this.beforeWrite
      this.beforeWrite = null
      await pause()
    }
    const old = this.objects.get(key)
    if (onlyIf?.etagMatches && old?.etag !== onlyIf.etagMatches) return null
    if (onlyIf?.etagDoesNotMatch === '*' && old) return null
    const bytes = Buffer.from(data)
    if (sha256) assert.equal(digest(bytes), sha256)
    const etag = String(++this.sequence)
    this.objects.set(key, { bytes, etag })
    return { etag }
  }

  async get(key, { range } = {}) {
    const object = this.objects.get(key)
    if (!object) return null
    const { bytes, etag } = object
    const body = range ? bytes.subarray(range.offset, range.offset + range.length) : bytes
    return { etag, body, text: async () => body.toString(), json: async () => JSON.parse(body.toString()) }
  }

  async list({ prefix, cursor = '0', limit }) {
    const keys = [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort()
    // Small pages exercise the Worker's cursor handling even with a tiny site.
    const end = Number(cursor) + Math.min(limit, 2)
    const objects = keys
      .slice(Number(cursor), end)
      .map((key) => ({ key, size: this.objects.get(key).bytes.length }))
    return { objects, truncated: end < keys.length, cursor: String(end) }
  }
}

function release(label) {
  const entries = new Map(required.map((name) => [name, Buffer.from(name)]))
  entries.set('index.html', Buffer.from(`<head></head><body>${label}</body>`))
  entries.set('media/demo.mp4', video)
  const files = [...entries].map(([name, bytes]) => [name, digest(bytes), bytes.length])
  return { entries, manifest: { files, id: digest(JSON.stringify(files)) } }
}

function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const site = 'unit-test'
  const worker = makeWorker({
    id: site,
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
  })
  const bucket = new MemoryBucket()
  const request = (path, init) =>
    worker.fetch(new Request('https://unit.test' + path, init), { BUCKET: bucket })
  const send = (body) => request(endpoint, { method: 'POST', body })
  function signed(data, bytes = Buffer.alloc(0)) {
    const header = Buffer.from(JSON.stringify({ site, time: Date.now(), ...data }))
    const length = Buffer.alloc(4)
    length.writeUInt32BE(header.length)
    const signature = sign('sha256', header, { key: privateKey, dsaEncoding: 'ieee-p1363' })
    return Buffer.concat([signature, length, header, bytes])
  }
  async function post(data, status = 200, bytes) {
    const res = await send(signed(data, bytes))
    const json = await res.json()
    assert.equal(res.status, status, JSON.stringify(json))
    return json
  }
  const plan = ({ manifest }) => post({ action: 'plan', ...manifest })
  async function upload({ entries }, missing) {
    for (const bytes of entries.values()) {
      const hash = digest(bytes)
      if (missing.includes(hash)) {
        assert.deepEqual(await post({ action: 'upload', hash, size: bytes.length }, 200, bytes), {
          saved: hash
        })
      }
    }
  }
  const activate = ({ manifest }, rev, status) => post({ action: 'activate', ...manifest, rev }, status)
  async function publish(version) {
    const { missing, rev } = await plan(version)
    await upload(version, missing)
    return activate(version, rev)
  }
  return { request, send, signed, post, bucket, plan, upload, activate, publish }
}

test('发布端拒绝未签名、错误签名、过期、站点不符和内容不符的请求', async () => {
  const { send, signed, post, bucket } = fixture()
  const status = { action: 'status' }
  assert.equal((await send(JSON.stringify(status))).status, 403)
  const invalid = signed(status)
  invalid[0] ^= 1
  assert.equal((await send(invalid)).status, 403)
  await post({ ...status, time: Date.now() - 360000 }, 403)
  await post({ ...status, site: 'another-site' }, 403)
  await post({ action: 'upload', hash: digest(video), size: video.length }, 403, Buffer.alloc(video.length))
  assert.equal(bucket.objects.size, 0)
})

test('缺少素材时禁止切换，补传后首次上线并返回带版本的页面', async () => {
  const { plan, upload, activate, post, request } = fixture()
  const first = release('第一版')
  const { rev, missing } = await plan(first)
  assert.equal(rev, 'initial')
  assert.equal(missing.length, first.entries.size)
  await upload(first, missing.slice(1))
  await activate(first, rev, 409)
  assert.equal((await request('/')).status, 404)
  const pending = await plan(first)
  assert.deepEqual(pending.missing, missing.slice(0, 1))
  await upload(first, pending.missing)
  const live = await activate(first, rev)
  assert.equal(live.id, first.manifest.id)
  assert.notEqual(live.rev, rev)
  assert.deepEqual(await post({ action: 'status' }), { ...live, previous: null })
  const home = await request('/')
  assert.equal(home.status, 200)
  assert.equal(home.headers.get('X-Yungou-Version'), live.id)
  const html = await home.text()
  assert.ok(html.includes(`<base href="/_yg/${live.id}/">`))
  assert.ok(html.includes('第一版'))
  await post({ action: 'rollback', rev: live.rev }, 409)
})

test('两个版本同时切换时只有一个成功，旧版本号不能覆盖新版本，回滚生成新版本号', async () => {
  const { bucket, plan, upload, activate, publish, post, request } = fixture()
  const first = await publish(release('第一版'))
  const second = release('第二版')
  const third = release('第三版')
  for (const version of [second, third]) {
    const { missing, rev } = await plan(version)
    assert.equal(rev, first.rev)
    assert.deepEqual(missing, [digest(version.entries.get('index.html'))])
    await upload(version, missing)
  }
  // Interleave the second writer after revision validation, before the conditional R2 put.
  let winner
  bucket.beforeWrite = async () => {
    winner = await activate(second, first.rev)
  }
  await activate(third, first.rev, 409)
  assert.equal(winner.id, second.manifest.id)
  await activate(third, first.rev, 409)
  await post({ action: 'rollback', rev: first.rev }, 409)
  assert.deepEqual(await post({ action: 'status' }), { ...winner, previous: first.id })
  assert.match(await (await request('/')).text(), /第二版/)
  assert.match(await (await request(`/_yg/${first.id}/index.html`)).text(), /第一版/)
  const restored = await post({ action: 'rollback', rev: winner.rev })
  assert.equal(restored.id, first.id)
  assert.notEqual(restored.rev, first.rev)
  assert.notEqual(restored.rev, winner.rev)
  assert.deepEqual(await post({ action: 'status' }), { ...restored, previous: winner.id })
  assert.match(await (await request('/')).text(), /第一版/)
})

test('带版本路径的 MP4 支持分段、开放区间、尾部、越界和 HEAD 请求', async () => {
  const { publish, request } = fixture()
  const { id } = await publish(release('影片'))
  const path = `/_yg/${id}/media/demo.mp4`
  for (const [range, start, end] of [
    ['2-5', 2, 5],
    ['7-', 7, 9],
    ['-4', 6, 9],
    ['8-20', 8, 9]
  ]) {
    const res = await request(path, { headers: { Range: 'bytes=' + range } })
    assert.equal(res.status, 206)
    assert.equal(res.headers.get('Content-Type'), 'video/mp4')
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes')
    assert.equal(res.headers.get('Content-Range'), `bytes ${start}-${end}/${video.length}`)
    assert.equal(res.headers.get('Content-Length'), String(end - start + 1))
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), video.subarray(start, end + 1))
  }
  const outside = await request(path, { headers: { Range: 'bytes=10-' } })
  assert.equal(outside.status, 416)
  assert.equal(outside.headers.get('Content-Range'), 'bytes */10')
  const head = await request(path, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('Content-Length'), String(video.length))
  assert.equal(head.body, null)
})
