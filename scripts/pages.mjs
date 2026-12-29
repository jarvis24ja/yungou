import fs from 'node:fs'
import path from 'node:path'
import { collect } from './publisher/client.mjs'
import { flat } from '../src/shared.js'
import { createHash } from 'node:crypto'
const root = path.resolve(import.meta.dirname, '..')
const digest = (b) => createHash('sha256').update(b).digest('hex')
export function pageFiles(release) {
  const { files, id } = collect(release)
  const content = new Map()
  for (const [name, sha] of files) {
    let bytes = fs.readFileSync(path.join(release, name))
    if (digest(bytes) !== sha) throw Error('发布包在写入过程中变化')
    if (name === 'index.html') {
      const html = bytes
        .toString()
        .replace(/\.\/(app\.js|config\.js|style\.css)"/g, './$1?v=' + id.slice(0, 12) + '"')
      if (!html.includes('app.js?v=')) throw Error('网站入口格式已更改')
      bytes = Buffer.from(html)
    }
    content.set('docs/' + name, bytes)
  }
  content.set('docs/.nojekyll', Buffer.alloc(0))
  content.set('docs/version.json', Buffer.from(JSON.stringify({ id }) + '\n'))
  return { id, content }
}
export function projectFiles(release) {
  const { id, content } = pageFiles(release)
  // Store the optimized media with the development build as well. Git stores each distinct blob once.
  for (const [name, bytes] of [...content]) {
    if (!['docs/.nojekyll', 'docs/version.json'].includes(name))
      content.set(
        'site/' + name.slice(5),
        name === 'docs/index.html' ? fs.readFileSync(path.join(release, 'index.html')) : bytes
      )
  }
  for (const name of [
    'data/catalog.json',
    'data/design.json',
    'data/overrides.json',
    '原型连线.tsv',
    '页面索引.html'
  ]) {
    const file = path.join(root, name)
    if (!fs.lstatSync(file).isFile()) throw Error('需要普通文件 ' + name)
    content.set(name, fs.readFileSync(file))
  }
  // Background screenshots used as source layers are never part of docs.
  for (const frame of JSON.parse(content.get('data/design.json'))) {
    for (const n of flat(frame)) {
      if (!n.src || content.has('site/' + n.src)) continue
      if (
        !['3421:9864', '3421:9877', '3421:9891'].includes(n.id) ||
        !/^media\/[a-f0-9]{40}\.webp$/.test(n.src)
      )
        throw Error('存在未打包的图片 ' + n.id)
      const file = path.join(root, 'site', n.src)
      if (!fs.lstatSync(file).isFile()) throw Error('素材路径异常')
      content.set('site/' + n.src, fs.readFileSync(file))
    }
  }
  return { id, content }
}
export function writeFiles(dest, content) {
  for (const [name, bytes] of content) {
    const out = path.join(dest, name)
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, bytes)
  }
}
