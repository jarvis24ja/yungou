import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { readDesign, hash } from './fig.mjs'
import { compileDesign } from './compile.mjs'
import { createCatalog } from './catalog.mjs'
import { flat, texts } from '../src/shared.js'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
export function newest() {
  const paths = fs
    .readdirSync('设计稿')
    .filter((s) => !s.startsWith('.') && s.endsWith('.fig'))
    .map((s) => '设计稿/' + s)
  return paths.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]
}
export async function sync(file = newest(), build = true) {
  if (!file) throw Error('请把 Figma 的完整 .fig 副本保存到「设计稿」文件夹。')
  console.log('读取', path.basename(file), '· 页面纯净版')
  const design = readDesign(file)
  const { frames, media, warnings } = compileDesign(design)
  const catalog = createCatalog(frames)
  if (!frames.some((f) => f.id === '3421:9862') || catalog.crafts.length !== 5 || warnings.length) {
    throw Error('主要画板或组件缺失，已保留上次版本。请核对是否为原文件的完整副本。' + warnings.join('、'))
  }
  const routes = []
  const videos = new Set(
    frames
      .flatMap(flat)
      .map((l) => l.video)
      .filter(Boolean)
  )
  for (const f of frames)
    for (const n of flat(f))
      for (const [event, a] of Object.entries(n.actions || {})) {
        const next = frames.find((x) => x.id === a.to)
        routes.push([
          f.name,
          f.id,
          n.id,
          (texts(n)[0] || n.name).slice(0, 25).replace(/[\n\t]/g, ' '),
          event,
          a.mode,
          next?.name || '组件',
          a.to,
          a.type,
          a.duration
        ])
        if (a.mode === 'NAVIGATE' && !next) warnings.push(f.name + ' → ' + a.to + ' 未在页面内找到目标')
      }
  fs.mkdirSync('site/media', { recursive: true })
  for (const [key, p] of media) {
    const output = 'site/media/' + key + '.webp'
    if (!fs.existsSync(output)) {
      const bytes =
        design.archive['images/' + key] || design.archive['images/' + hash(p.imageThumbnail?.hash)]
      if (!bytes) throw Error('图片未完整下载，请完整导出。缺少 ' + key)
      await sharp(bytes)
        .resize({ width: 2100, height: 2100, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 87 })
        .toFile(output + '.tmp')
      fs.renameSync(output + '.tmp', output)
    }
  }
  for (const v of videos) {
    const bytes = design.archive['videos/' + path.basename(v, '.mp4')]
    if (!bytes) throw Error('未找到视频 ' + v)
    if (!fs.existsSync('site/' + v)) fs.writeFileSync('site/' + v, bytes)
  }
  const writes = {
    'data/design.json': JSON.stringify(frames),
    'data/catalog.json': JSON.stringify(catalog, null, 2),
    '原型连线.tsv':
      '\ufeff来源\t画板ID\t图层ID\t图层文字\t事件\t动作\t目标\t目标ID\t动画\t毫秒\n' +
      routes.map((r) => r.join('\t')).join('\n')
  }
  const backup = '备份/' + new Date().toISOString().replace(/[:.]/g, '-')
  for (const file of Object.keys(writes))
    if (fs.existsSync(file)) {
      fs.mkdirSync(backup, { recursive: true })
      fs.copyFileSync(file, backup + '/' + path.basename(file))
    }
  try {
    for (const [file, content] of Object.entries(writes)) {
      fs.writeFileSync(file + '.tmp', content)
      fs.renameSync(file + '.tmp', file)
    }
    if (build) await (await import('./build.mjs')).buildSite()
  } catch (err) {
    for (const file of Object.keys(writes)) {
      const b = backup + '/' + path.basename(file)
      if (fs.existsSync(b)) fs.copyFileSync(b, file)
    }
    throw err
  }
  console.log(
    frames.length,
    '张画板 ·',
    media.size,
    '张图 ·',
    videos.size,
    '个视频 ·',
    routes.length,
    '条交互'
  )
  if (warnings.length) console.warn(warnings.join('\n'))
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await sync(process.argv[2])
