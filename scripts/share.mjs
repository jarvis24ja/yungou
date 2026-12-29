import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { zipSync, unzipSync } from 'fflate'
import { collect } from './publisher/client.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const types = {
  mp4: 'video/mp4',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif'
}

// The base64 data is deduplicated. Browser-managed URLs also support seeking in the five videos.
function player(media, code) {
  return `(function(){
    const data=${JSON.stringify(media)}, urls = new Map();
    function YungouMedia(id) {
      if (!urls.has(id)) {
        const [type, raw] = data[id];
        const binary = atob(raw);
        const bytes = new Uint8Array(binary.length);
        for (let i=0; i<bytes.length; i++) bytes[i]=binary.charCodeAt(i);
        urls.set(id, URL.createObjectURL(new Blob([bytes], {type})));
        delete data[id];
      }
      return urls.get(id);
    }
    ${code}
  })();`
}

export function standalone(files) {
  const text = (name) => Buffer.from(files[name]).toString('utf8')
  const list = new Map()
  const media = []
  const js = text('app.js').replace(
    /(["'])(media\/[\w.-]+\.(?:webp|png|mp4|jpg|jpeg|avif))\1/gi,
    (_, q, key) => {
      if (!files[key]) throw Error('缺少素材 ' + key)
      if (!list.has(key)) {
        list.set(key, media.length)
        media.push([types[key.split('.').pop().toLowerCase()], Buffer.from(files[key]).toString('base64')])
      }
      return 'YungouMedia(' + list.get(key) + ')'
    }
  )
  if (list.size !== Object.keys(files).filter((name) => name.startsWith('media/')).length)
    throw Error('网页中的媒体引用已变化，不能生成单文件。')
  const css = text('style.css').replace(
    /url\(["']?(images\/[\w-]+\.png)["']?\)/g,
    (_, key) => 'url(data:image/png;base64,' + Buffer.from(files[key]).toString('base64') + ')'
  )
  const cfg = text('config.js')
  if (
    /<\/script/i.test(cfg + js) ||
    /<\/style/i.test(css) ||
    /-----BEGIN [\w ]*PRIVATE KEY-----/.test(cfg + js)
  )
    throw Error('页面内容不适合嵌入单文件。')
  const notice = text('Leaflet-LICENSE.txt').replaceAll('--', '–')
  const html = text('index.html')
    .replace(
      '<link rel="stylesheet" href="./style.css" />',
      () => '<!-- ' + notice + ' -->\n<style>' + css + '</style>'
    )
    .replace(
      '<script src="./config.js"></script>',
      () => '<script>' + cfg + '\nwindow.YUNGOU.apiBase="";window.YUNGOU.enableAI=false;</script>'
    )
    .replace('<script defer src="./app.js"></script>', '')
    .replace('</body>', () => '<script>' + player(media, js) + '</script>\n</body>')
  if (
    !html.includes('function YungouMedia') ||
    /(?:src|href)="\.\/(?:app\.js|config\.js|style\.css)"/.test(html)
  )
    throw Error('网页入口格式已变，请先更新打包脚本。')
  return Buffer.from(html)
}

function archive(files) {
  const bytes = zipSync(files, { level: 4 })
  const verified = unzipSync(bytes)
  for (const [name, content] of Object.entries(files))
    if (!Buffer.from(verified[name]).equals(content)) throw Error('压缩包校验失败 ' + name)
  return bytes
}

export function share(folder) {
  const { files, id } = collect(folder)
  const data = Object.fromEntries(files.map(([name]) => [name, fs.readFileSync(path.join(folder, name))]))
  const html = standalone(data)
  const output = path.join(root, '分享', id.slice(0, 12))
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'Yungou.html'), html)
  fs.writeFileSync(path.join(output, '云构访客版.zip'), archive({ 'Yungou.html': html }))
  fs.writeFileSync(path.join(output, '云构静态网站.zip'), archive(data))
  console.log('已生成访客版和独立托管包。网页版本', id.slice(0, 12))
  console.log(output)
  return output
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(root)
  let folder = process.argv[2]
  if (!folder) {
    const name = new Date().toISOString().replace(/[:.]/g, '-')
    execFileSync(process.execPath, ['scripts/export-web.mjs'], {
      stdio: 'inherit',
      env: { ...process.env, YUNGOU_RELEASE_NAME: name, YUNGOU_EXPORT_ONLY: '1' }
    })
    folder = path.join('发布', name)
  }
  share(folder)
}
