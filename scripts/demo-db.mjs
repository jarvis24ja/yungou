// 可选的 SQLite 联调示例，只向浏览器开放查询。不接管生产数据库。
import fs from 'node:fs'
import { applyOverrides } from '../src/shared.js'
import { DatabaseSync } from 'node:sqlite'

export function database(filename = 'data/demo.sqlite') {
  const db = new DatabaseSync(filename)
  db.exec('CREATE TABLE IF NOT EXISTS content (kind TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(kind,id))')
  const rows = db.prepare('SELECT body FROM content WHERE kind=? ORDER BY rowid')
  const row = db.prepare('SELECT body FROM content WHERE kind=? AND id=?')
  const add = db.prepare('INSERT INTO content VALUES(?,?,?)')
  const many = (kind) => rows.all(kind).map((r) => JSON.parse(r.body))
  const one = (kind, id) => {
    const r = row.get(kind, id)
    return r ? JSON.parse(r.body) : null
  }
  if (!db.prepare('SELECT 1 FROM content LIMIT 1').get()) {
    const data = applyOverrides(
      JSON.parse(fs.readFileSync('data/catalog.json', 'utf8')),
      JSON.parse(fs.readFileSync('data/overrides.json', 'utf8'))
    )
    db.exec('BEGIN')
    try {
      for (const kind of ['crafts', 'buildings', 'documents', 'regions'])
        for (const record of data[kind]) {
          add.run(kind, record.id || record.frame, JSON.stringify(record))
        }
      for (const kind of ['pages', 'provinces']) add.run('config', kind, JSON.stringify(data[kind]))
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return {
    close: () => db.close(),
    query(endpoint) {
      if (endpoint === '/catalog')
        return {
          crafts: many('crafts'),
          buildings: many('buildings'),
          documents: many('documents'),
          regions: many('regions'),
          pages: one('config', 'pages'),
          provinces: one('config', 'provinces')
        }
      const parts = endpoint.match(/^\/(crafts|buildings|provinces)\/([\w-]+)$/)
      if (!parts) return null
      const [, kind, id] = parts
      if (kind === 'provinces') {
        const saved = one('config', 'provinces')?.[id] || one(kind, id)
        if (saved) return saved
        const geo = JSON.parse(fs.readFileSync('public/geo/china.json', 'utf8'))
        const name = geo.features.find((f) => String(f.properties.adcode) === id)?.properties.name
        if (!name) return null
        return {
          name,
          items: many('buildings').filter((b) =>
            b.location?.includes(name.replace(/(省|市|自治区|特别行政区)$/, ''))
          )
        }
      }
      return one(kind, id)
    }
  }
}
