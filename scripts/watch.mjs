// Wait for a complete local save. Failed or partial exports leave the last build intact.
import fs from 'node:fs'
import { newest, sync } from './sync.mjs'
function latest() {
  const name = newest()
  if (!name) return
  const { size, mtimeMs } = fs.statSync(name)
  return { name, mtimeMs, key: [name, size, mtimeMs].join('/') }
}
export function watchDesign() {
  let done,
    previous,
    busy = false
  const first = latest()
  if (first && first.mtimeMs <= fs.statSync('data/design.json').mtimeMs) done = first.key
  console.log('正在监视「设计稿」目录。请在 Figma 使用 Save Local Copy… 保存完整副本。')
  return setInterval(async () => {
    if (busy) return
    try {
      const next = latest()
      if (!next || next.key === done) return
      if (next.key !== previous) {
        previous = next.key
        return
      }
      if (Date.now() - next.mtimeMs < 2500) return
      busy = true
      done = next.key
      await sync(next.name)
      console.log('同步完成，正在更新预览。')
    } catch (e) {
      console.error('同步未完成，请检查副本后重新保存。', e.message)
    } finally {
      busy = false
    }
  }, 1500)
}
