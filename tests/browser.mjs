import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { app } from '../scripts/server.mjs'
import { database } from '../scripts/demo-db.mjs'
const frames = JSON.parse(fs.readFileSync('data/design.json'))
const local = pathToFileURL(
  process.env.YUNGOU_HTML || (process.env.YUNGOU_STATIC_DIR || 'site') + '/index.html'
).href
const db = database(':memory:')
const server = app(db)
await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
const http = 'http://127.0.0.1:' + server.address().port + '/'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 827 }, reducedMotion: 'reduce' })
// Keep repeated map interaction tests deterministic without requesting real public tiles.
await page.route('https://tile.openstreetmap.org/**', (route) =>
  route.fulfill({ path: 'site/images/marker-shadow.png', contentType: 'image/png' })
)
const requestedArtwork = []
const backgrounds = frames
  .filter((frame) => ['3421:9862', '3421:9876', '3421:9890'].includes(frame.id))
  .map((frame) => frame.children[0].src)
  .filter(Boolean)
page.on('request', (r) => {
  if (backgrounds.some((path) => r.url().endsWith(path))) requestedArtwork.push(r.url())
})
page.setDefaultTimeout(3300)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (e) => {
  if (e.type() === 'error') errors.push(e.text().slice(0, 250))
})
const frame = (k) => page.locator('[data-frame="3421:' + k + '"]')
const wait = (k) => frame(k).waitFor({ state: 'visible' })
const layer = (k) => page.locator('[data-id="' + (typeof k === 'number' ? '3421:' + k : k) + '"]')
const press = async (k, to) => {
  await layer(k).click()
  await wait(to)
}
const open = async (k, url = local) => {
  await page.goto(url + '#/3421:' + k)
  await wait(k)
}
async function singleMap() {
  assert.equal(await page.locator('.map.leaflet-container').count(), 1)
  assert.equal(await page.locator('.leaflet-tile-pane .leaflet-layer').count(), 1)
  await page.locator('.leaflet-tile-loaded').first().waitFor({ state: 'attached' })
  assert.equal(await page.locator('.geo-blur, .imagery, .leaflet-image-layer, .province-name').count(), 0)
  assert.equal(await page.getByText(/^(在线底图|设计底图)$/).count(), 0)
  assert.deepEqual(requestedArtwork, [])
}
async function toggleMap({ mobile = false, hidden = false } = {}) {
  const nav = page.locator(mobile ? '.mobile-bar' : 'nav')
  const caption = page.locator(mobile ? '.map-heading' : '[data-id="3421:9867"],[data-id="3421:9881"]')
  const url = page.url()
  const map = await page.locator('.map').elementHandle()
  const area = page.locator('path[data-area="350000"]')
  // A drag can finish with Leaflet's inertial pan. Compare after the movement settles.
  await area.evaluate(async (node) => {
    let previous = '',
      stable = 0
    const deadline = performance.now() + 3200
    while (stable < 6) {
      if (performance.now() > deadline) throw Error('地图持续移动，无法验证清屏')
      await new Promise(requestAnimationFrame)
      const { x, y, width } = node.getBoundingClientRect()
      const now = [x, y, width].join(',')
      stable = previous === now ? stable + 1 : 0
      previous = now
    }
  })
  const start = await area.boundingBox()
  assert.equal(await nav.isVisible(), !hidden)
  for (const next of [!hidden, hidden]) {
    await page.getByRole('button', { name: next ? '清屏显示' : '恢复视图', exact: true }).click()
    assert.equal(page.url(), url)
    assert.ok(await map.evaluate((element) => element.isConnected))
    assert.equal(await nav.isVisible(), !next)
    assert.equal(await caption.isVisible(), !next)
    assert.deepEqual(await area.boundingBox(), start)
    await singleMap()
  }
}
try {
  for (const f of frames) {
    await open(f.id.slice(5))
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))))
    assert.equal(await page.locator('.missing').count(), 0, '图片丢失 ' + f.name)
    assert.equal(await page.locator('nav').isVisible(), f.id !== '3421:9890')
    if (['3421:9862', '3421:9876', '3421:9890'].includes(f.id)) await singleMap()
  }
  assert.deepEqual(errors, [])
  console.log('完成 ' + frames.length + ' 页本地打开和媒体检查')
  await open(9862)
  assert.equal(await page.locator('path[data-area]').count(), 34)
  const path = page.locator('[data-area="350000"]')
  const start = await path.boundingBox()
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await page.waitForFunction(
    (w) => document.querySelector('[data-area="350000"]').getBoundingClientRect().width > w * 1.1,
    start.width
  )
  await toggleMap()
  await page.getByRole('button', { name: '复位' }).click()
  await page.waitForFunction(
    (w) => Math.abs(document.querySelector('[data-area="350000"]').getBoundingClientRect().width - w) < 4,
    start.width
  )
  const bounds = await path.boundingBox()
  await page.mouse.move(480, 450)
  await page.mouse.down()
  await page.mouse.move(545, 420, { steps: 10 })
  await page.mouse.up()
  await page.waitForFunction(
    (x) => Math.abs(document.querySelector('[data-area="350000"]').getBoundingClientRect().x - x) > 20,
    bounds.x
  )
  await toggleMap()
  await page.getByRole('button', { name: '复位' }).click()
  await page.waitForFunction(
    (x) => Math.abs(document.querySelector('[data-area="350000"]').getBoundingClientRect().x - x) < 5,
    start.x
  )
  await path.click()
  await wait(9810)
  await press(9824, 10290)
  await press(10306, 10307)
  await press(10317, 10290)
  await layer(10292).hover()
  await press('3305:10481', 10274)
  await press('293:2715', 10290)
  await press('236:984', 9862)
  await press(9868, 9876)
  await toggleMap()
  await open(9890)
  await toggleMap({ hidden: true })
  await open(9876)
  await page.locator('.map-tools').getByRole('button', { name: '选择省份' }).click()
  await page.getByRole('button', { name: '安徽省' }).click()
  await page.getByText('安徽省 · 建筑谱系').waitFor()
  await page.locator('.province-card').first().click()
  await page.getByRole('heading', { name: '徽州传统民居' }).waitFor()
  await page.keyboard.press('Escape')
  console.log('地图缩放、拖动、选省、清屏恢复、闽西切换与村落详情通过')
  await press('236:966', 9794)
  await press(9802, 10079)
  const shandong = layer(10149)
  await shandong.locator('.core').click()
  await page.keyboard.press('Shift+Tab')
  const outline = await shandong.locator('.satellite:focus-visible').evaluate((n) => {
    const css = getComputedStyle(n)
    return [css.borderRadius, css.outlineStyle, css.boxShadow]
  })
  assert.equal(outline[0], '50%')
  assert.equal(outline[1], 'none')
  assert.notEqual(outline[2], 'none')
  await shandong.locator('.satellite').first().click()
  assert.equal(await page.locator('dialog[open]').count(), 0)
  assert.equal(await page.locator('#status.orbit-note').textContent(), '鲁中暂无独立档案')
  console.log('圆形焦点及无档案技艺节点检查通过')
  for (const [k, to] of [
    [10150, 10157],
    [10187, 10194],
    [10227, 10236]
  ]) {
    await layer(k).hover()
    await layer(k).locator('.core').click()
    await wait(to)
  }
  for (const [group, leaf, to] of [
    [10271, 10475, 9908],
    [10271, 10469, 10048],
    [10269, 10469, 9943],
    [10266, 10475, 9978],
    [10267, 10469, 10013]
  ]) {
    await layer(group).hover()
    await layer(group)
      .locator('[data-id="3305:' + leaf + '"]')
      .click()
    await wait(to)
    await page.waitForFunction(() => document.querySelector('video')?.duration > 0)
    assert.equal(await page.locator('.case').count(), 5)
    await page.locator('.case').first().click()
    await page.locator('dialog[open]').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.gallery-strip img').first().click()
    await page.keyboard.press('ArrowRight')
    await page.getByText(/^2 \/ /).waitFor()
    await page.keyboard.press('Escape')
    await press('293:2715', 10236)
  }
  console.log('五项技艺、视频元数据、案例与画廊通过')
  await press('236:975', 10557)
  await press(10566, 10647)
  await page.locator('input.search').fill('闽南')
  assert.equal(await page.locator('.document').count(), 1)
  await press(10711, 10713)
  await page.locator('input.search').fill('徽州')
  assert.equal(await page.locator('.building').count(), 1)
  await layer(10722).click()
  await page.locator('.building').first().click()
  await wait(10324)
  await press('293:2715', 10713)
  console.log('文献和建筑库检索、进入详情并返回通过')
  await press('236:936', 10521)
  const send = async (next) => {
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await wait(next)
  }
  await send(10371)
  await send(10337)
  await press('2111:9140', 10348)
  await press(10358, 10337)
  await send(10360)
  await press('293:2715', 10521)
  await press('2082:8933', 10532)
  await send(10384)
  await send(10425)
  await send(10467)
  await send(10398)
  await send(10497)
  console.log('问答演示、侧栏、检索、评价、修复与生成流程通过')
  await open(9908, http)
  await page.waitForFunction(() => document.querySelector('video')?.duration > 0)
  await page.route('**/api/v1/crafts/hongwa', (r) =>
    r.fulfill({ json: { data: { name: '测试技艺', summary: '接口联调内容', cases: [], gallery: [] } } })
  )
  await open(10048, http)
  await page.getByText('接口联调内容').waitFor()
  assert.equal(await page.locator('.case').count(), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const f of frames) {
    await open(f.id.slice(5))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  }
  for (const id of [9862, 9876, 9890]) {
    await open(id)
    await toggleMap({ mobile: true, hidden: id === 9890 })
  }
  await open(10521)
  await page
    .locator('.chat-form input[type=file]')
    .setInputFiles('site/media/' + fs.readdirSync('site/media').find((f) => f.endsWith('.webp')))
  await page.locator('.attachment img').waitFor()
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await page.getByText('图片已在本地预览').waitFor()
  await page.keyboard.press('Escape')
  await open(9794)
  await layer(9802).click()
  await wait(10079)
  await page.getByRole('button', { name: '福建省  →' }).click()
  await wait(10157)
  await page.setViewportSize({ width: 1410, height: 865 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await press('236:984', 9862)
  await press('236:966', 9794)
  await press(9802, 10079)
  await page.waitForFunction(() => !document.getAnimations().length)
  assert.deepEqual(errors, [])
  console.log('SQLite 联调、外部响应替换及移动端检查通过')
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  server.close()
  db.close()
}
