// Optional Figma REST import for text-only corrections. Full media and layout come from .fig.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { flat } from '../src/shared.js'
import { createCatalog } from './catalog.mjs'
import { figmaKey, run } from './network.mjs'
export function updateText(original, nodes) {
  const frames = structuredClone(original)
  let changed = 0,
    matched = 0,
    skipped = 0
  for (const frame of frames) {
    const document = nodes?.[frame.id]?.document
    if (!document || document.id !== frame.id || document.type !== 'FRAME')
      throw Error('云端画板与本机不匹配。请改用完整 .fig 副本。')
    const byId = new Map(
      flat(document)
        .filter((n) => n.type === 'TEXT')
        .map((n) => [n.id, n])
    )
    function update(n, parents = []) {
      if (n.kind === 'TEXT') {
        const id = parents.length ? 'I' + [...parents, n.id].join(';') : n.id
        const cloud = byId.get(id)
        if (!cloud || typeof cloud.characters !== 'string') {
          if (!parents.length) throw Error('云端普通文字图层缺失，请重新保存完整副本。图层 ' + n.id)
          skipped++
          return
        }
        matched++
        const text = cloud.characters.replaceAll('\r', '').trimEnd()
        if (n.text !== text) {
          n.text = text
          if (text.includes('\n')) delete n.line
          changed++
        }
      }
      const branch = n.kind === 'INSTANCE' ? [...parents, n.id] : parents
      for (const child of n.children || []) update(child, branch)
    }
    update(frame)
  }
  if (!matched) throw Error('没有能可靠匹配的文字图层，请使用完整副本。')
  return { frames, matched, skipped, changed }
}
export function fetchFrames(token, frames, request = run) {
  if (!/^[a-zA-Z0-9_.-]{12,256}$/.test(token)) throw Error('请在本机填写有效的 Figma 只读令牌。')
  const ids = frames.map((f) => f.id)
  if (!ids.length || ids.some((id) => !/^\d+:\d+$/.test(id))) throw Error('画板 ID 异常。')
  const url = 'https://api.figma.com/v1/files/' + figmaKey + '/nodes?ids=' + encodeURIComponent(ids.join(','))
  // stdin only, never in argv, a URL, a log, the project or the public web page.
  const bytes = request(
    'curl',
    [
      '-q',
      '-sS',
      '--proto',
      '=https',
      '--compressed',
      '--max-time',
      '90',
      '-H',
      '@-',
      '-w',
      '\n%{http_code}',
      url
    ],
    { input: 'X-Figma-Token: ' + token + '\n', maxBuffer: 100 * 1024 * 1024 }
  )
  const code = Number(bytes.slice(-3))
  if (code === 429) throw Error('Figma 接口达到频次限制。请改用完整副本，或稍后再试。')
  if (code !== 200)
    throw Error(
      'Figma 读取失败（HTTP ' + code + '），请确认令牌有效、具备 file_content:read 及文件访问权限。'
    )
  const data = JSON.parse(bytes.slice(0, -3))
  return updateText(frames, data.nodes)
}
export async function importCloud(token) {
  process.chdir(fileURLToPath(new URL('..', import.meta.url)))
  console.log('读取 Figma 云端对应画板的文字图层…')
  const { frames, matched, skipped, changed } = fetchFrames(
    token,
    JSON.parse(fs.readFileSync('data/design.json'))
  )
  console.log(
    '匹配 ' + matched + ' 个文字图层，变更 ' + changed + ' 个，未匹配的组件文字 ' + skipped + ' 个。'
  )
  if (skipped) throw Error('部分组件的文字无法可靠匹配。请改用完整副本，未写入任何改动。')
  if (!changed) return
  const catalog = createCatalog(frames)
  if (catalog.crafts.length !== 5) throw Error('技艺字段检查异常，已停止。')
  const backup = '备份/' + new Date().toISOString().replace(/[:.]/g, '-') + '-cloud'
  fs.mkdirSync(backup, { recursive: true })
  const writes = { 'design.json': JSON.stringify(frames), 'catalog.json': JSON.stringify(catalog, null, 2) }
  for (const file in writes) fs.copyFileSync('data/' + file, backup + '/' + file)
  fs.copyFileSync('原型连线.tsv', backup + '/原型连线.tsv')
  try {
    for (const [file, content] of Object.entries(writes)) {
      fs.writeFileSync('data/' + file + '.tmp', content)
      fs.renameSync('data/' + file + '.tmp', 'data/' + file)
    }
    await (await import('./build.mjs')).buildSite()
    fs.mkdirSync('.work', { recursive: true })
    fs.writeFileSync('.work/cloud.json', JSON.stringify({ matched, changed }))
  } catch (e) {
    for (const file in writes) fs.copyFileSync(backup + '/' + file, 'data/' + file)
    throw e
  }
}
