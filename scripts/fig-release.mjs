import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import timers from 'node:timers/promises'
import { newest } from './sync.mjs'

const root = path.resolve(import.meta.dirname, '..')
const designs = path.join(root, '设计稿')
const releases = path.join(root, '发布')

function directory(dir) {
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory())
    throw Error('目录不存在或路径不安全 ' + dir)
}

function fileInfo(file) {
  const stat = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false })
  if (!stat?.isFile() || !stat.size) throw Error('文件不存在、为空或路径不安全 ' + file)
  return stat
}

export function latestDesign() {
  directory(designs)
  const candidates = fs
    .readdirSync(designs, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.') && entry.name.endsWith('.fig'))
  // newest() also considers directories and follows links. Never import either.
  const selected = candidates.every((entry) => entry.isFile())
    ? newest()
    : candidates
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(designs, entry.name))
        .sort((a, b) => fs.lstatSync(b).mtimeMs - fs.lstatSync(a).mtimeMs)[0]
  if (!selected) throw Error('请先在「设计稿」目录保存完整的 .fig 副本。')
  const file = path.resolve(root, selected)
  if (path.dirname(file) !== designs || !candidates.some((e) => e.isFile() && e.name === path.basename(file)))
    throw Error('设计稿路径不安全，请检查「设计稿」目录。')
  const { dev, ino, size, mtimeNs, ctimeNs } = fileInfo(file)
  return { file, stamp: [dev, ino, size, mtimeNs, ctimeNs].join('/') }
}

function run(args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'] })
    child.once('error', reject)
    child.once('close', (code, signal) => {
      if (code === 0) resolve()
      else reject(Error(args[0] + ' 执行失败，已停止发布。退出状态 ' + (signal || code)))
    })
  })
}

function verifyFiles(dir, names, folders = []) {
  directory(dir)
  const expected = new Set([...names, ...folders])
  const entries = fs.readdirSync(dir)
  if (!names.length || entries.length !== expected.size || entries.some((name) => !expected.has(name)))
    throw Error('导出内容缺失或包含额外文件 ' + dir)
  for (const name of names) fileInfo(path.join(dir, name))
}

function verifyRelease(out) {
  directory(releases)
  verifyFiles(
    out,
    ['index.html', 'app.js', 'config.js', 'style.css', 'Leaflet-LICENSE.txt'],
    ['images', 'media']
  )
  const icons = fs.readdirSync(path.join(root, 'site/images')).filter((name) => /^[\w-]+\.png$/i.test(name))
  verifyFiles(path.join(out, 'images'), icons)
  const code = fs.readFileSync(path.join(out, 'app.js'), 'utf8')
  const assets = code.match(/media\/[\w.-]+\.(?:webp|mp4|png|jpg|jpeg|avif)/gi) || []
  verifyFiles(
    path.join(out, 'media'),
    assets.map((asset) => path.basename(asset))
  )
}

export async function prepareRelease() {
  const { file, stamp } = latestDesign()
  const checkDesign = () => {
    const latest = latestDesign()
    if (file !== latest.file || stamp !== latest.stamp)
      throw Error('设计稿仍在写入或已发生变化。请等待保存完成后再发布。')
  }
  await timers.setTimeout(2500)
  checkDesign()
  await run(['scripts/sync.mjs', file])
  checkDesign()
  return exportChecked(checkDesign)
}

export async function exportChecked(checkDesign = () => {}) {
  await run(['--test', 'tests/site.test.mjs'])

  const name = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomBytes(4).toString('hex')
  const out = path.join(releases, name)
  fs.mkdirSync(releases, { recursive: true })
  directory(releases)
  if (fs.lstatSync(out, { throwIfNoEntry: false })) throw Error('发布目录已存在，已停止导出。')
  await run(['scripts/export-web.mjs'], { ...process.env, YUNGOU_RELEASE_NAME: name })
  checkDesign()
  verifyRelease(out)
  return out
}
