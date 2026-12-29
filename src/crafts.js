import { $, el, button, img, click, modal, gallery, choice, notify } from './ui.js'
import { flat, texts, images, keyOf, craftKeys, fid } from './shared.js'
import { data, entry } from './api.js'
import { chooseProvince, provinces, selectProvince } from './map.js'

const sections = [
  ['全国总览', 9862],
  ['福建省风貌区', 9810],
  ['闽南风貌区', 10290],
  ['闽西风貌区', 10307],
  ['营造技艺', 9794],
  ['华东片区', 10079],
  ['福建省', 10157],
  ['闽南民居', 10194],
  ['营造构件', 10236]
]
export function sectionMenu(go) {
  choice(
    '切换内容',
    [...sections, ...data.crafts.map((c) => [c.name, c.frame || 'craft/' + c.id])].map(([name, id]) => [
      name,
      () => go(id)
    ])
  )
}
export function showBuilding(item, go) {
  if (item.frame) return go(item.frame)
  const describe = (b) =>
    modal(
      b.name,
      b.image && img(b.image, b.name),
      b.location,
      b.tags,
      b.description || (!b.tags && '暂无建筑介绍。'),
      b.resources
    )
  if (!item.buildingId && (!item.id || !data.buildings.some((x) => x.id === item.id))) return describe(item)
  entry('building', item.buildingId || item.id, item)
    .then((x) => describe({ ...item, ...x }))
    .catch((e) => notify(e.message))
}
function listOfCases(root, items, go) {
  const rows = el('div', 'case-rows')
  const tools = el('div', 'cases-tools')
  const title = el('h3', 'block-title', '典型建筑检索列表')
  const count = el('span', '', '共返回 ' + items.length + ' 个案例')
  let sorted = false
  const draw = () => {
    rows.replaceChildren()
    const entries = sorted ? [...items].sort((a, b) => a.name.localeCompare(b.name, 'zh')) : items
    for (const item of entries) {
      const b = button('', () => showBuilding(item, go), 'case')
      const info = el('div')
      info.append(
        el('strong', '', item.name),
        el('p', '', item.description || item.location || item.tags || '建筑案例'),
        el('span', '', '查看详情  →')
      )
      b.append(info)
      if (item.image) b.append(img(item.image, item.name))
      rows.append(b)
    }
    if (!items.length) rows.append(el('p', 'empty', '暂无相关案例'))
  }
  const order = button(
    '按相关度排序 ⌄',
    () => {
      sorted = !sorted
      order.textContent = sorted ? '按名称排序 ⌄' : '按相关度排序 ⌄'
      draw()
    },
    'link'
  )
  tools.append(count, order)
  root.classList.add('cases')
  root.replaceChildren(title, tools, rows)
  draw()
}
export function detailPage(board, frame, go, signal, customId) {
  const target = customId || craftKeys[keyOf(frame)]
  const child = (name) => frame.children.find((x) => x.name === name)
  const local = data.crafts.find((x) => x.id === target)
  const nodes = {
    heading: $(board, child('Frame 32').id).querySelector('.text'),
    summary: $(board, frame.children.find((x) => x.text).id),
    list: $(board, child('典型建筑检索列表').id),
    process: $(board, child('Frame 45').id),
    gallery: $(board, child('Frame 44').id),
    media: $(board, frame.children.find((n) => n.video).id)
  }
  for (const layer of frame.children.filter((n) => n.src && !n.video)) $(board, layer.id)?.remove()
  const show = (item) => {
    if (!item || signal.aborted) return
    const c = { ...local, ...item }
    nodes.heading.textContent = c.name + '制作工艺'
    const drop = $(board, '293:2721')
    if (drop) drop.textContent = c.name
    nodes.summary.classList.add('readable')
    nodes.summary.textContent = c.summary || '技艺介绍待补充。'
    nodes.process.classList.add('flow')
    nodes.process.replaceChildren(
      el('h3', 'block-title', '工艺流程'),
      el('p', '', c.process || '此项工艺流程待补充。')
    )
    const media = nodes.media
    media.replaceChildren()
    if (c.video) {
      const v = el('video')
      v.controls = true
      v.playsInline = true
      v.preload = 'metadata'
      if (c.poster) v.poster = c.poster
      v.setAttribute('aria-label', c.name + '工艺视频')
      v.src = c.video
      v.onerror = () => {
        media.replaceChildren(c.poster ? img(c.poster, c.name) : el('p', 'empty', '视频暂不可用'))
        notify('本视频无法播放，请检查文件路径和编码。')
      }
      media.append(v)
    } else media.append(c.poster ? img(c.poster, c.name) : el('p', 'empty', '暂无视频'))
    listOfCases(nodes.list, c.cases || [], go)
    const drawing = el('div', 'drawing'),
      strip = el('div', 'gallery-strip')
    drawing.append(el('h3', 'block-title', '相关图纸'))
    if (c.drawing)
      drawing.append(
        click(img(c.drawing, c.name + '图纸'), () => gallery([c.drawing], 0, c.name + '图纸'), '放大图纸')
      )
    else drawing.append(el('p', 'empty', '暂无图纸'))
    const pane = el('div', 'examples')
    const head = el('h3', 'block-title', '精选案例')
    const controls = el('div', 'arrows')
    for (const [label, dir] of [
      ['←', -1],
      ['→', 1]
    ])
      controls.append(button(label, () => strip.scrollBy({ left: dir * 400, behavior: 'smooth' }), 'link'))
    head.append(controls)
    ;(c.gallery || []).forEach((src, i) =>
      strip.append(click(img(src, c.name + ' ' + (i + 1)), () => gallery(c.gallery, i, c.name)))
    )
    if (!c.gallery?.length) strip.append(el('p', 'empty', '暂无图集'))
    pane.append(head, strip)
    nodes.gallery.classList.add('craft-gallery')
    nodes.gallery.replaceChildren(drawing, pane)
  }
  if (local) show(local)
  else Object.values(nodes).forEach((node) => node.replaceChildren())
  if (window.YUNGOU.apiBase)
    entry('craft', target, local, signal)
      .then((item) => {
        if (item && item !== local) show(item)
        if (!item && !local && !signal.aborted) nodes.summary.textContent = '该技艺暂无资料。'
      })
      .catch((e) => {
        if (!signal.aborted) {
          nodes.summary.textContent = '加载失败，' + e.message
          notify('技艺详情加载失败')
        }
      })
  else if (!local) nodes.summary.textContent = '该技艺暂无资料。'
}
function orbits(board, frame, go) {
  const groups = frame.children.filter((n) => n.master === '3305:10487')
  if (!groups.length) return
  const region = data.regions.find((r) => r.frame === frame.id)
  if (region && frame.children.some((c) => c.name === 'Frame 32')) {
    const h = $(board, frame.children.find((c) => c.name === 'Frame 32').id).querySelector('.text')
    if (region.title) h.textContent = region.title
    const p = frame.children.find((c) => c.text)
    if (p && region.summary) $(board, p.id).textContent = region.summary
  }
  for (const group of groups) {
    const orbit = $(board, group.id)
    orbit.classList.add('orbit')
    const item = region?.items?.find((n) => n.id === group.id)
    const main = group.children.find((n) => n.id === '3305:10434')
    const name = item?.name || texts(main)[0]
    const center = $(orbit, main.id)
    center.classList.add('core')
    center.querySelector('.text').textContent = name
    const toggle = () => {
      board.querySelectorAll('.pinned').forEach((n) => {
        if (n !== orbit) n.classList.remove('pinned')
      })
      orbit.classList.toggle('pinned')
    }
    if (item?.frame) click(center, () => go(item.frame), name)
    if (!center.onclick) click(center, toggle, name)
    else if (matchMedia('(hover:none)').matches) {
      const original = center.onclick
      center.onclick = (e) => {
        // Keyboard activation and compact-layout links already have their own controls.
        if (e.detail === 0 || orbit.classList.contains('pinned')) return original(e)
        e.stopPropagation()
        toggle()
      }
    }
    const directions = {
      10463: 135,
      10472: -45,
      10466: 45,
      10481: -135,
      10478: 180,
      10482: 0,
      10469: 90,
      10475: -90
    }
    let slot = 0
    for (const n of group.children) {
      const node = $(orbit, n.id)
      const angle = directions[n.id.split(':')[1]]
      if (angle == null) continue
      const baseLabel = texts(n)[0] || ''
      const assigned = /^[·.]+$/.test(baseLabel) ? null : item?.children?.[slot++]
      const t = (assigned?.name || assigned || baseLabel).replace(/\n/g, '')
      node.classList.add('satellite')
      const a = (angle * Math.PI) / 180,
        r = group.w * 0.373
      node.style.setProperty('--dx', Math.cos(a) * r + 'px')
      node.style.setProperty('--dy', Math.sin(a) * r + 'px')
      const label = node.querySelector('.text')
      if (label) {
        label.textContent = t
        const f = Math.min(
          n.w * 0.22,
          (n.w * 0.83) / Math.max(2, t.length > 4 ? Math.ceil(t.length / 2) : t.length)
        )
        Object.assign(label.style, {
          inset: '0',
          width: '100%',
          height: '100%',
          textAlign: 'center',
          fontSize: Math.max(f, 10) + 'px',
          whiteSpace: 'normal',
          display: 'grid',
          alignItems: 'center',
          padding: '6%',
          lineHeight: '1.25'
        })
      }
      if (assigned?.frame) click(node, () => go(assigned.frame), t)
      else if (!n.actions?.ON_CLICK) {
        const craft = data.crafts.find((c) => c.name === t)
        const next = { 闽西: 10307, 闽南: 10194, 官式大厝: 10236 }[t]
        click(
          node,
          () => {
            if (craft) go(craft.frame || 'craft/' + craft.id)
            else if (next) go(next)
            else if (!t || /^[·.]+$/.test(t)) sectionMenu(go)
            else notify(t + '暂无独立档案', 1800, 'orbit-note')
          },
          t || '更多'
        )
      }
    }
    const sidebar = frame.children.find((c) => c.name === 'Frame 145')
    if (sidebar) {
      const title = flat(sidebar).find((c) => c.text?.trim().startsWith(name.replace('风貌区', '')))
      if (title) click($(board, title.id), () => center.click(), name)
    }
  }
}
export function collections(board, frame, go, signal, customId) {
  const key = keyOf(frame)
  if (craftKeys[key]) detailPage(board, frame, go, signal, customId)
  const dropdown = $(board, '293:2720')
  if (dropdown && !dropdown.closest('[role="button"]'))
    click(dropdown, () => (key === '9810' ? chooseProvince(go) : sectionMenu(go)), '切换地区或技艺')
  if (key === '9794') {
    for (const c of frame.children[0].children) {
      const b = $(board, c.id)
      b.classList.add('area-card')
      const area = texts(c)[0]
      if (c.actions?.ON_CLICK) continue
      const codes = {
        东北: [21, 22, 23],
        华北: [11, 12, 13, 14, 15],
        西北: [61, 62, 63, 64, 65],
        华中: [41, 42, 43],
        华南: [44, 45, 46, 81, 82],
        西南: [50, 51, 52, 53, 54]
      }
      click(
        b,
        () =>
          choice(
            area + '片区',
            provinces
              .filter((f) => codes[area]?.includes(Math.floor(f.properties.adcode / 10000)))
              .map(({ properties: p }) => [p.name, () => selectProvince(p.adcode, go)])
          ),
        area + ' · 开始探索'
      )
    }
  }
  orbits(board, frame, go)
  if (key === '9810') {
    const zones = data.regions.find((g) => g.frame === fid(10157))?.items || []
    for (const c of frame.children[1].children) {
      const label = texts(c)[0].replace('蒲仙', '莆仙')
      const item = zones.find((z) => z.name === label)
      const b = $(board, c.id)
      b.classList.add('area-card')
      $(b, '512:2632').textContent = label
      if (!c.actions?.ON_CLICK) {
        if (item)
          $(b, '512:2634').textContent = item.children
            .map((x) => x.name || x)
            .filter((t) => t !== '宁镇')
            .join(' · ')
        click(
          b,
          () =>
            modal(
              label,
              img(images(c)[0]),
              item?.children.map((x) => x.name || x).join(' · '),
              button('查看福建省风貌区', () => go(10157))
            ),
          label
        )
      }
    }
    const pics = frame.children[2].children.filter((n) => n.src)
    pics.forEach((n, i) =>
      click(
        $(board, n.id),
        () =>
          gallery(
            pics.map((x) => x.src),
            i,
            '村落谱系精选图集'
          ),
        '查看图集 ' + (i + 1)
      )
    )
    click($(board, 9854).lastElementChild, () => chooseProvince(go), '地区筛选')
  }
  if (['10290', '10307'].includes(key)) {
    const group = frame.children.find((n) => n.name === 'Group 323')
    const names = ['莆仙', '闽南', '闽西', '闽中', '闽北', '闽东']
    const zones = data.regions.find((g) => g.frame === fid(10157))?.items || []
    group.children.forEach((n, i) => {
      const shape = $(board, n.id)
      const name = names[i]
      const title = $(board, frame.children.find((x) => x.text === name).id)
      const open = () => {
        if (n.actions?.ON_CLICK) return go(n.actions.ON_CLICK.to, n.actions.ON_CLICK)
        if (name === '闽南') return go(10290)
        if (name === '闽西') return go(10307)
        const zone = zones.find((z) => z.name === name + '风貌区')
        modal(
          name + '风貌区',
          zone?.children.map((x) => x.name || x).join(' · '),
          button('福建省风貌区', () => go(10157))
        )
      }
      const svg = shape.querySelector('svg')
      const path = svg?.querySelector('path')
      if (path) {
        const hit = path.cloneNode()
        hit.classList.add('area-hit')
        hit.setAttribute('fill', 'transparent')
        svg.prepend(hit)
        shape.classList.add('polygon')
      }
      click(shape, open, name + '风貌区')
      click(title, open, name)
    })
  }
  if (key === '10274') {
    const list = frame.children.find((c) => c.name === '典型建筑检索列表')
    const rows = flat(list)
      .filter((x) => x.name === '典型建筑卡片')
      .map((n) => ({ name: texts(n)[0], image: images(n)[0] }))
    listOfCases($(board, list.id), rows, go)
    const picture = $(board, 10280)
    click(picture, () => gallery(images(frame.children[2]), 0, '村落影像'), '放大影像')
    const opts = $(board, 10288)
    const switches = frame.children
      .find((c) => c.name === 'Component 19')
      .children.filter((n) => n.master?.endsWith(':5059') || n.master?.endsWith(':5082'))
    switches.forEach((n, i) => {
      const b = $(opts, n.id)
      const name = [
        'DGM 高程',
        '坡度',
        '坡向',
        '沟壑密度',
        '平均温度',
        '年降水量',
        '太阳辐射',
        '建筑类型分布'
      ][i]
      click(
        b,
        () => {
          const src = data.pages?.[frame.id]?.layers?.[name]
          if (!src) return notify(name + '图层尚未接入。')
          b.classList.toggle('enabled')
          picture.querySelector('img').src = b.classList.contains('enabled')
            ? src
            : images(frame.children[2])[0]
        },
        name
      )
    })
    for (const n of frame.children
      .find((c) => c.name === 'Component 19')
      .children.filter((n) => n.master?.endsWith(':5012')))
      click($(opts, n.id), () => go(10713), texts(n)[0])
  }
}
