import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import timers from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

// Run the release coordinator in isolation. The test importer never reads a real design.
async function fixture(t) {
  t.mock.method(timers, 'setTimeout', async () => {})
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'yungou-fig-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const designs = path.join(root, '设计稿')
  const file = path.join(designs, '最新.fig')
  const script = path.join(root, 'scripts/fig-release.mjs')
  fs.mkdirSync(designs)
  fs.mkdirSync(path.dirname(script))
  fs.copyFileSync(new URL('../scripts/fig-release.mjs', import.meta.url), script)
  fs.writeFileSync(
    path.join(root, 'scripts/sync.mjs'),
    `import fs from 'node:fs'
    export const newest = () => '设计稿/最新.fig'
    if (process.argv[1] === import.meta.filename) {
      fs.writeFileSync('imported.txt', process.argv[2])
      fs.appendFileSync(process.argv[2], '修改')
    }`
  )
  const { prepareRelease } = await import(pathToFileURL(script))
  return { root, designs, file, prepareRelease }
}

test('拒绝空文件，不读取链接目标', async (t) => {
  const { root, file, prepareRelease } = await fixture(t)
  fs.writeFileSync(file, '')
  await assert.rejects(prepareRelease(), /为空/)
  fs.unlinkSync(file)
  fs.symlinkSync(path.join(root, 'scripts/sync.mjs'), file)
  await assert.rejects(prepareRelease(), /保存完整/)
  assert.ok(!fs.existsSync(path.join(root, 'imported.txt')))
})

test('设计稿仍在写入时停止，避免启动导入', async (t) => {
  const { root, file, prepareRelease } = await fixture(t)
  fs.writeFileSync(file, '最初')
  const preparing = prepareRelease()
  fs.appendFileSync(file, '追加')
  await assert.rejects(preparing, /发生变化/)
  assert.ok(!fs.existsSync(path.join(root, 'imported.txt')))
})

test('只向导入程序传递最新普通文件的绝对路径，导入期间有改动则停止导出', async (t) => {
  const { root, designs, file, prepareRelease } = await fixture(t)
  const old = path.join(designs, '上次.fig')
  fs.writeFileSync(old, '上次')
  fs.utimesSync(old, 1, 1)
  fs.writeFileSync(file, '最新')
  fs.writeFileSync(path.join(designs, '.隐藏.fig'), '隐藏')
  fs.mkdirSync(path.join(designs, '目录.fig'))
  fs.symlinkSync(old, path.join(designs, '链接.fig'))
  await assert.rejects(prepareRelease(), /发生变化/)
  assert.equal(fs.readFileSync(path.join(root, 'imported.txt'), 'utf8'), file)
  assert.ok(!fs.existsSync(path.join(root, '发布')))
})
