import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { buildSite } from './build.mjs'

// Build a fresh, standalone static directory. Never copy the workspace or previous exports.
await buildSite()
const name = process.env.YUNGOU_RELEASE_NAME || new Date().toISOString().replace(/[:.]/g, '-')
if (!/^[A-Za-z0-9_-]{1,80}$/.test(name)) throw Error('无效的发布目录名称')
const out = path.join('发布', name)
fs.mkdirSync('发布', { recursive: true })
if (fs.lstatSync('发布').isSymbolicLink()) throw Error('请使用真实的发布目录')
fs.mkdirSync(out)
fs.mkdirSync(path.join(out, 'media'))
for (const file of ['index.html', 'app.js', 'config.js', 'style.css', 'Leaflet-LICENSE.txt'])
  fs.copyFileSync(path.join('site', file), path.join(out, file))
fs.mkdirSync(path.join(out, 'images'))
for (const entry of fs.readdirSync('site/images', { withFileTypes: true })) {
  if (entry.isFile() && /^[\w-]+\.png$/i.test(entry.name))
    fs.copyFileSync(path.join('site/images', entry.name), path.join(out, 'images', entry.name))
}

const code = fs.readFileSync('site/app.js', 'utf8')
const media = new Set(code.match(/media\/[\w.-]+\.(?:webp|mp4|png|jpg|jpeg|avif)/gi))
for (const asset of media) {
  const src = path.join('site', asset)
  const dest = path.join(out, asset)
  // The media IDs in the local Figma archive are content hashes. Never serve an
  // old compressed clip if someone replaced the file under its original name.
  const cached = path.join('public/web-video', path.basename(asset))
  if (
    asset.endsWith('.mp4') &&
    fs.existsSync(cached) &&
    (createHash('sha1').update(fs.readFileSync(src)).digest('hex') === path.basename(asset, '.mp4') ||
      fs.readFileSync(src).equals(fs.readFileSync(cached)))
  ) {
    fs.copyFileSync(cached, dest)
  } else if (asset.endsWith('.mp4') && process.platform === 'darwin') {
    console.log('生成视频副本', asset)
    execFileSync('/usr/bin/avconvert', ['--source', src, '--preset', 'Preset1280x720', '--output', dest], {
      stdio: ['ignore', 'ignore', 'inherit']
    })
  } else fs.copyFileSync(src, dest)
  if (!fs.statSync(dest).size) throw Error('文件为空 ' + asset)
}
console.log('已生成独立网站目录', out)
if (process.env.YUNGOU_RELEASE_NAME && !process.env.YUNGOU_EXPORT_ONLY)
  console.log('导出完成，接下来核对文件并同步到原网址。')
else console.log('独立网页已准备好。')
