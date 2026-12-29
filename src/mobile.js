import { $, el, button, click, choice, img, gallery, modal } from './ui.js'
import { flat, images, texts, keyOf, craftKeys, byId } from './shared.js'
import { data } from './api.js'
import { sectionMenu } from './crafts.js'

const navigation = [
  ['建筑谱系', 9862],
  ['数字基因', 10557],
  ['营造技艺', 9794],
  ['智能问答', 10521]
]
const subnav = [
  ['基因库概览', 10557],
  ['基因标注库', 10647],
  ['建筑实例库', 10713]
]
const modes = [
  ['智能识别', 10521],
  ['复合检索', 10532],
  ['智能生成', 15943]
]
function mobileBar(list, active, go) {
  const bar = el('div', 'mobile-bar')
  for (const [n, id] of list) bar.append(button(n, () => go(id), active === id ? 'current' : ''))
  return bar
}
// Reuse the same controls and event handlers, reflowing dense boards into a single column.
export function mobileLayout(host, board, frame, go, menu) {
  const key = +keyOf(frame)
  const content = el('div', 'compact')
  const map = host.classList.contains('geo')
  const category = frame.name.startsWith('智能')
    ? 10521
    : frame.name.startsWith('营造')
      ? 9794
      : frame.name.startsWith('数字')
        ? 10557
        : 9862
  const slot = (id, cls = '', parent = content) => {
    const node = typeof id === 'object' ? id : $(board, id)
    if (!node) return
    node.classList.add('flow-node')
    if (cls) node.classList.add(cls)
    parent.append(node)
    return node
  }
  function title(name, summary) {
    content.append(el('h1', '', name))
    if (summary) content.append(el('p', 'intro', summary))
  }
  host.append(content)
  const nav = mobileBar(navigation, category, go)
  nav.append(button('☰', menu, 'mobile-menu'))
  content.append(nav)
  if (map) {
    if (!host.querySelector('.province-panel')) {
      const hero = el('div', 'mobile-hero')
      const name = flat(frame).find((x) => parseFloat(x.css?.fontSize) > 36)?.text
      hero.append(
        button(name || '中国传统建筑数字基因库', () => go(key === 9862 ? 9876 : 9862), 'map-heading'),
        button('全国总览', () => go(9862), 'link'),
        button('福建省风貌区 ›', () => go(9810), 'link')
      )
      content.append(hero, el('button', 'mobile-clear', '清屏显示'))
    }
    return
  }
  const prev = $(board, '293:2715')
  if (prev) {
    const row = el('div', 'compact-sub')
    row.append(
      button('← 返回', () => prev.click(), 'link'),
      button(
        $(board, '293:2721')?.textContent || '选择内容',
        () => $(board, '293:2720')?.click() || undefined,
        'link'
      )
    )
    content.append(row)
  }
  if (craftKeys[key]) {
    slot(frame.children[0].id)
    slot(frame.children.find((x) => x.video).id, 'mobile-video')
    slot(board.querySelector('.readable'))
    slot(board.querySelector('.flow'))
    slot(board.querySelector('.craft-gallery'))
    slot(board.querySelector('.cases'))
  } else if (key === 9794 || key === 9810) {
    const list = frame.children[key === 9794 ? 0 : 1]
    const heading = frame.children[key === 9794 ? 1 : 0]
    title(...texts(heading).slice(0, 2))
    const strip = el('div', 'mobile-cards')
    content.append(strip)
    for (const c of list.children) slot(c.id, '', strip)
    if (key === 9810) {
      content.append(button('地区筛选', () => $(board, 9854).lastElementChild.click()))
      content.append(el('h2', '', '村落谱系精选图集'))
      const photos = el('div', 'photo-grid')
      for (const c of frame.children[2].children) if (c.src) slot(c.id, '', photos)
      content.append(photos)
    }
  } else if ([10290, 10307, 10079, 10157, 10194, 10236].includes(key)) {
    const group = data.regions.find((g) => g.frame === frame.id)
    if ([10290, 10307].includes(key)) {
      content.append(
        mobileBar(
          [
            ['闽南风貌区', 10290],
            ['闽西风貌区', 10307]
          ],
          key,
          go
        )
      )
      const outline = frame.children.find((c) => c.name === 'Group 323')
      const art = slot(outline.id, 'mini-map')
      art.style.zoom = Math.min(1, (innerWidth - 64) / outline.w)
      for (const label of frame.children.filter((x) => x.text)) {
        const t = $(board, label.id)
        t.style.top = label.y - outline.y + 'px'
        t.style.left = label.x - outline.x + 'px'
        art.append(t)
      }
    } else title(group?.title || texts(frame)[0], group?.summary || texts(frame)[1])
    for (const node of frame.children.filter((c) => c.master === '3305:10487')) {
      const main = node.children.find((n) => n.id === '3305:10434')
      const cluster = el('section', 'compact-group')
      const wrap = $(board, node.id)
      const open = (n) => $(wrap, n.id)?.click()
      const core = $(wrap, main.id).textContent
      cluster.append(
        main.actions?.ON_CLICK ? button(core + '  →', () => open(main), 'link') : el('h3', '', core)
      )
      const options = el('div', 'compact-tags')
      for (const leaf of node.children.filter((n) => n.master && texts(n)[0]))
        options.append(button($(wrap, leaf.id).textContent, () => open(leaf)))
      cluster.append(options)
      content.append(cluster)
    }
  } else if (key === 10274) {
    title(texts(byId(frame, 10284))[0], byId(frame, 10281).text)
    slot(10280, 'mobile-image')
    slot(10288, 'mobile-layers')
    slot(board.querySelector('.cases'))
  } else if (category === 10557) {
    content.append(mobileBar(subnav, key === 10324 ? 10713 : key, go))
    if (key === 10324) {
      title(texts(frame)[0])
      const grid = el('div', 'photo-grid')
      for (const n of frame.children.filter((x) => x.src)) slot(n.id, '', grid)
      content.append(grid, el('p', 'intro', texts(frame)[1]))
    } else {
      const heading = frame.children.find((n) => n.name === '页面标题与二级导航')
      title(...texts(heading).slice(0, 2))
      if (key === 10557) {
        const overview = byId(frame, 10597)
        const cover = el('div', 'mobile-cover')
        if (images(overview)[0])
          cover.style.backgroundImage = 'linear-gradient(#0003,#000b),url(' + images(overview)[0] + ')'
        cover.append(
          el('h2', '', texts(overview)[1]),
          el('p', '', texts(overview)[2]),
          button('探索数字基因  →', () => go(10647), 'link')
        )
        content.append(cover)
        for (const n of byId(frame, 10615).children) {
          const b = button('', () => $(board, n.id).click(), 'resource-card')
          const lines = texts(n)
          const info = el('div')
          info.append(el('strong', '', lines[0]), el('p', '', lines[1]), el('span', '', lines[2]))
          b.append(img(images(n)[0]), info)
          content.append(b)
        }
        content.append(button('浏览建筑实例  →', () => go(10713)))
      }
      if (key === 10647) {
        slot(10669)
        const tags = el('div', 'compact-tags')
        for (const id of [10651, 10652, 10653, 10675])
          tags.append(button($(board, id).textContent, () => $(board, id).click()))
        content.append(tags)
        slot(10662)
        slot(board.querySelector('.documents'))
        slot(10684, 'compact-preview')
        content.append(button('进入建筑实例  →', () => go(10713)))
      }
      if (key === 10713) {
        slot(10716)
        const inputs = el('div', 'mobile-filters')
        for (let i = 10718; i <= 10721; i++) slot(i, '', inputs)
        content.append(
          inputs,
          button('重置筛选', () => $(board, 10722).click(), 'link')
        )
        slot(10724)
        slot(10726)
      }
    }
  } else if (category === 10521) {
    host.style.backgroundImage = 'linear-gradient(0deg,#0008,#0001),url(' + frame.children[0].src + ')'
    host.style.backgroundSize = 'cover'
    title('智能问答')
    if (modes.some((m) => m[1] === key)) content.append(mobileBar(modes, key, go))
    for (const c of frame.children.slice(1)) {
      if (
        c.name === '顶部导航栏' ||
        c.name === 'Group 313' ||
        c.name === 'Component 20' ||
        c.name === '返回按钮、下拉导航' ||
        c.name === 'Component 22' ||
        c.text === '智能问答'
      )
        continue
      if (c.src) {
        slot(c.id, 'mobile-image')
        continue
      }
      if (c.text) {
        content.append(el('p', 'intro', c.text))
        continue
      }
      const pics = images(c)
      if (pics.length)
        for (const [i, src] of pics.entries())
          content.append(click(img(src), () => gallery(pics, i, '问答示例')))
      if (c.w < 260 && c.h > 280 && c.id !== '3421:10451') continue
      const textNodes = flat(c).filter((x) => x.text)
      if (!textNodes.length) continue
      const tags = el('div', 'compact-tags')
      for (const n of textNodes) {
        const b = $(board, n.id)
        if (b?.onclick || b?.parentElement?.onclick) tags.append(button(n.text, () => b.click()))
        else if (n.text.length > 12) content.append(el('p', 'intro', n.text))
      }
      if (tags.childElementCount) content.append(tags)
    }
    slot(board.querySelector('.chat-form'))
  } else {
    content.append(button('页面导航', menu))
    host.classList.add('unmapped')
  }
}
