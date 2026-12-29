import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { flat, fid, byId, craftKeys } from '../src/shared.js'
import { database } from '../scripts/demo-db.mjs'
import { createCatalog } from '../scripts/catalog.mjs'

const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'))
const frames = read('data/design.json')
const catalog = read('data/catalog.json')
const ids = frames.map((n) => n.id)
const all = frames.flatMap(flat)
const page = (id) => frames.find((x) => x.id === fid(id))
test('所有初版业务节点均可访问，允许后续新增画板', () => {
  assert.equal(ids.length, new Set(ids).size)
  assert.ok(frames.length >= 33)
  assert.ok(page(15943) && page(10384))
  assert.ok(page(9862))
  for (const n of all) {
    for (const a of Object.values(n.actions || {})) {
      if (a.mode === 'NAVIGATE') assert.ok(ids.includes(a.to), n.name + ' → ' + a.to)
    }
  }
})
test('图像、视频、地理数据随网站发布', () => {
  for (const n of all)
    for (const uri of [n.src, n.video].filter(Boolean)) assert.ok(fs.statSync('site/' + uri).size > 0)
  assert.equal(read('public/geo/china.json').features.filter((x) => x.properties.name).length, 34)
  assert.equal(read('public/geo/fujian.json').features.length, 9)
})
test('五项技艺均有独立主键和视频，修改图层文字会传递到目录', () => {
  for (const [id, slug] of Object.entries(craftKeys)) {
    const item = catalog.crafts.find((c) => c.id === slug)
    assert.ok(item.video && item.drawing && item.gallery.length)
    assert.equal(item.frame, fid(+id))
  }
  const copy = structuredClone(frames)
  byId(
    copy.find((x) => x.id === fid(9908)),
    9913
  ).text = '同步测试'
  assert.equal(createCatalog(copy).crafts.find((c) => c.id === 'yanwei').summary, '同步测试')
})
test('SQLite 演示库读取接口详情和空结果', () => {
  const db = database(':memory:')
  try {
    assert.equal(db.query('/catalog').crafts.length, catalog.crafts.length)
    assert.equal(db.query('/crafts/yanwei').name, catalog.crafts.find((c) => c.id === 'yanwei').name)
    assert.equal(db.query('/buildings/building-1').id, 'building-1')
    assert.ok(db.query('/provinces/340000').items.length)
    assert.equal(db.query('/crafts/not-found'), null)
  } finally {
    db.close()
  }
})
