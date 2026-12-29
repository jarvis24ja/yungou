// Run only inside the Sites checkout. This build contains the public verification key, never a private key.
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { required } from './protocol.mjs'
const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8')
const target = JSON.parse(read('target.json'))
const manifest = JSON.parse(fs.readFileSync('.openai/hosting.json', 'utf8'))
if (manifest.project_id !== target.id || manifest.r2 !== 'BUCKET' || manifest.static)
  throw Error('错误的托管目标或存储配置')
const protocol = read('protocol.mjs')
const worker = read('worker.mjs').replace(/^import [^\n]+from '\.\/protocol\.mjs'\s*/, '')
// Retain the original page during initial migration until the first full R2 activation.
const seed = {}
for (const name of [...required, 'media/d318f26722ef7341ddb9832babe62c47c9d783e4.webp']) {
  const asset = 'baseline/' + name
  if (fs.existsSync(asset)) seed[name] = gzipSync(fs.readFileSync(asset)).toString('base64')
}
const source =
  protocol +
  '\n' +
  worker +
  '\nexport default makeWorker(' +
  JSON.stringify(target) +
  ',' +
  JSON.stringify(seed) +
  ')\n'
fs.mkdirSync('dist/server', { recursive: true })
fs.mkdirSync('dist/.openai', { recursive: true })
fs.copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json')
fs.writeFileSync('dist/server/index.js', source)
if (
  typeof (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default
    .fetch !== 'function'
)
  throw Error('站点发布模块未通过校验')
console.log('已构建并验证云构发布服务')
