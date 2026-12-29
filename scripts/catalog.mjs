import { flat, byId, texts, images, craftKeys, keyOf } from '../src/shared.js'

// Stable API keys are independent of Figma page order and display names.
export function createCatalog(frames) {
  const catalog = { crafts: [], regions: [], buildings: [], documents: [], provinces: {}, pages: {} }
  for (const f of frames) {
    const key = keyOf(f)
    const slug = craftKeys[key]
    if (slug) {
      const child = (name) => f.children.find((x) => x.name === name)
      const list = flat(f).filter((x) => x.name === '典型建筑卡片')
      const video = f.children.find((n) => n.video)
      const name = texts(child('Frame 32'))[0]?.replace('制作工艺', '')
      let summary = f.children.find((x) => x.text)?.text || ''
      let process = texts(child('Frame 45')).at(-1) || ''
      if (slug === 'chuding' && summary.startsWith('燕尾脊')) summary = ''
      if (slug === 'chuding' && process.includes('燕尾')) process = ''
      const drawing = f.children.find((n) => n.src && !n.video)
      catalog.crafts.push({
        id: slug,
        frame: f.id,
        name,
        summary,
        process,
        video: video?.video || '',
        poster: video?.src || '',
        drawing: drawing?.src || '',
        gallery: images(child('Frame 44')),
        cases: list.map((n, i) => ({
          id: slug + '-' + (i + 1),
          name: texts(n)[0],
          description: '',
          image: images(n)[0]
        }))
      })
    }
    const groups = f.children.filter((x) => x.master === '3305:10487')
    if (groups.length) {
      catalog.regions.push({
        frame: f.id,
        title: texts(f)[0],
        summary: f.children.find((n) => n.text)?.text || '',
        items: groups.map((n) => ({
          id: n.id,
          name: texts(n).at(-1),
          children: texts(n)
            .slice(0, -1)
            .filter((x) => !/^[·.]+$/.test(x))
        }))
      })
    }
    if (key === '10713')
      catalog.buildings = byId(f, 10726).children.map((n, i) => {
        const t = texts(n)
        return {
          id: 'building-' + (i + 1),
          name: t[0],
          location: t[1],
          tags: t[2],
          resources: t[3],
          description: '',
          image: images(n)[0],
          frame: n.actions?.ON_CLICK?.to || ''
        }
      })
    if (key === '10647')
      catalog.documents = byId(f, 10668)
        .children.filter((n) => n.master)
        .map((n, i) => {
          const t = texts(n)
          return {
            id: 'doc-' + (i + 1),
            name: t[0],
            type: t[1].split(' · ')[0],
            description: t[1],
            tags: [t[2]],
            url: ''
          }
        })
  }
  return catalog
}
