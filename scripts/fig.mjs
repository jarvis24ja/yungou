// 仅读取本地 .fig，转换当前页面所依赖的图层、原型和媒体。
import fs from 'node:fs'
import { inflateRawSync, zstdDecompressSync } from 'node:zlib'
import { unzipSync } from 'fflate'
import { decodeBinarySchema, compileSchema } from 'kiwi-schema'
export const id = (g) => (g ? g.sessionID + ':' + g.localID : '')
export const hash = (b) => (b ? Buffer.from(b).toString('hex') : '')

export function readDesign(path) {
  const archive = unzipSync(fs.readFileSync(path), {
    filter: (f) =>
      (f.name === 'canvas.fig' || /^(images|videos)\/[0-9a-f]+$/i.test(f.name)) && f.originalSize < 512e6
  })
  const buf = Buffer.from(archive['canvas.fig'] || [])
  if (buf.toString('ascii', 0, 8) !== 'fig-kiwi') throw Error('请选择 Figma Design 的 .fig 本地副本。')
  let pos = 12
  function next() {
    const length = buf.readUInt32LE(pos)
    pos += 4
    const chunk = buf.subarray(pos, (pos += length))
    const decompress = chunk.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync : inflateRawSync
    return decompress(chunk, { maxOutputLength: 768e6 })
  }
  const schema = decodeBinarySchema(next())
  for (const x of schema.definitions) {
    for (const item of [x, ...x.fields])
      if (!/^[a-zA-Z0-9_]+$/.test(item.name)) throw Error('不支持的文件格式')
  }
  const message = compileSchema(schema).decodeMessage(next())
  const nodes = new Map(),
    tree = new Map()
  for (const n of message.nodeChanges) {
    nodes.set(id(n.guid), n)
    const parent = id(n.parentIndex?.guid)
    if (!tree.has(parent)) tree.set(parent, [])
    tree.get(parent).push(n)
  }
  for (const arr of tree.values())
    arr.sort((a, b) => (a.parentIndex?.position < b.parentIndex?.position ? -1 : 1))
  const children = (n) => tree.get(typeof n === 'string' ? n : id(n.guid)) || []
  const page = message.nodeChanges.find((n) => n.type === 'CANVAS' && n.name.trim() === '页面纯净版')
  if (!page) throw Error('未找到名为「页面纯净版」的页面，请确认设计文件和页面名称。')
  return { nodes, children, page, blobs: message.blobs, archive }
}
