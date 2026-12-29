import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { signingKey, connect, target } from './publisher/client.mjs'
import { prepareRelease } from './fig-release.mjs'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const mode = process.argv[2] || 'publish'
const lock = path.join('发布', '.online.lock')
let held = false
try {
  if (!['publish', 'status', 'rollback'].includes(mode)) throw Error('未知的发布操作。')
  const api = connect(signingKey())
  console.log('目标网站 ' + target.origin)
  if (mode === 'status') {
    const status = await api.status()
    console.log('当前线上版本', status.id || '等待首次发布', '上一版', status.previous || '暂无')
  } else {
    fs.mkdirSync('发布', { recursive: true })
    if (fs.lstatSync('发布').isSymbolicLink()) throw Error('请使用真实的发布目录')
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      throw Error('本目录已有发布任务，请勿重复点击。若上一次被强制关闭，请查看手册第 09 节。')
    }
    held = true
    let id
    if (mode === 'rollback') id = await api.rollback()
    else {
      const before = await api.status()
      const dir = await prepareRelease()
      console.log('正在发布 ' + path.relative(process.cwd(), dir))
      id = await api.publish(dir, before.rev)
    }
    console.log('已核对公开网站，当前版本 ' + id.slice(0, 12) + '。')
    console.log(target.origin)
  }
} catch (error) {
  process.exitCode = 1
  console.error('未完成发布确认。' + error.message)
  console.error('可运行 node scripts/publish.mjs status 核对当前版本。')
} finally {
  if (held) fs.unlinkSync(lock)
}
