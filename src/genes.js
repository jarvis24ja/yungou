import { $, el, click, button, field, select, img, modal, gallery, notify } from './ui.js'
import { data } from './api.js'
import { byId, flat, keyOf, texts, images } from './shared.js'
import { showBuilding, sectionMenu } from './crafts.js'

const menu = {
  'go/overview': [10557, '基因库概览'],
  'go/annotations': [10647, '基因标注库'],
  'go/buildings': [10713, '建筑实例库']
}
let queryTag = ''
function buildingGrid(board, frame, go) {
  const list = $(board, 10726)
  list.classList.add('buildings')
  const rows = data.buildings
  const tags = (item) => String(item.tags || '').split(/\s*[/、,，]\s*/)
  const dimensions = [
    ['全部地区', (b) => [b.location?.split(/[· ]/)[0]]],
    ['建筑类型', (b) => [b.type || b.name]],
    ['基因类别', tags],
    ['资料状态', (b) => [b.status || '示例建筑']]
  ]
  const filters = dimensions.map(([name, fn], i) => {
    const s = select(name, rows.flatMap(fn), draw)
    $(board, 10718 + i).replaceChildren(s)
    return s
  })
  const search = field('搜索建筑名称、地域或基因', draw)
  $(board, 10716).replaceChildren(search)
  const message = $(board, 10724)
  click($(board, 10722), () => {
    filters.forEach((s) => (s.value = ''))
    search.value = ''
    draw()
  })
  function draw() {
    const term = search.value.trim().toLowerCase()
    const result = rows.filter(
      (r) =>
        [r.name, r.location, r.description, r.tags].join(' ').toLowerCase().includes(term) &&
        filters.every((s, i) => !s.value || dimensions[i][1](r).includes(s.value))
    )
    message.textContent = '共找到 ' + result.length + ' 个建筑实例'
    list.replaceChildren()
    for (const b of result) {
      const card = button(
        '',
        () => {
          const action = byId(frame, 10727).actions?.ON_CLICK
          if (b.id === 'building-1' && action && b.frame) go(b.frame, action)
          else showBuilding(b, go)
        },
        'building'
      )
      const meta = el('div', 'building-inner')
      const footer = el('footer')
      footer.append(el('span', '', b.status || '示例建筑'), el('span', '', '查看建筑详情  →'))
      meta.append(
        el('strong', '', b.name),
        el('p', '', b.location),
        el('span', '', b.tags),
        el('p', 'resources', b.resources),
        footer
      )
      card.append(img(b.image, b.name), meta)
      list.append(card)
    }
    if (!result.length) list.append(el('p', 'empty', '没有匹配的建筑，试试重置筛选。'))
  }
  draw()
}
function documents(board, go) {
  const docs = data.documents
  const area = (d) => d.region || d.description?.split(' · ')[1] || '全国'
  const title = (d) => [d.name, d.description, d.tags].join(' ')
  const region = select('全部地区', docs.map(area), draw)
  $(board, 10662).replaceChildren(region)
  const list = el('div', 'documents')
  const mount = $(board, 10668)
  for (let id = 10677; id <= 10682; id++) $(board, id)?.remove()
  mount.append(list)
  let kind = '',
    sort = false,
    current
  const input = field('搜索文献名称、课题或基因关键词', draw)
  if (queryTag) {
    input.value = queryTag
    queryTag = ''
  }
  const form = $(board, 10669)
  form.classList.add('doc-search')
  form.replaceChildren(input, button('检索', draw, 'link'))
  const kinds = { 10651: '', 10652: '文献资料', 10653: '课题谱系文件', 10673: '', 10674: '课题谱系文件' }
  for (const [id, type] of Object.entries(kinds)) {
    const trigger = $(board, +id)
    if (+id <= 10653)
      trigger.textContent =
        (type || '全部资源') +
        '  ' +
        String(docs.filter((d) => !type || type === d.type).length).padStart(2, '0')
    click(trigger, () => {
      kind = type
      input.value = region.value = ''
      draw()
    })
  }
  for (let id = 10655; id <= 10659; id++) {
    const node = $(board, id)
    click(node, () => {
      input.value = node.textContent.slice(0, 2)
      kind = ''
      draw()
    })
  }
  click($(board, 10675), () => {
    sort = !sort
    $(board, 10675).textContent = sort ? '默认排序' : '按名称排序'
    draw()
  })
  click($(board, 10701), () => go(10713))
  function selectDoc(item) {
    current = item
    $(board, 10689).textContent = item?.name || '请选择文献'
    $(board, 10690).textContent = item?.summary || item?.tags?.join(' · ') || ''
    $(board, 10691).textContent = item ? '资源类型    ' + item.type : ''
    $(board, 10692).textContent = item ? '覆盖区域    ' + area(item) : ''
    $(board, 10693).textContent = item ? '资源状态    ' + (item.url ? '已归档' : '演示摘要') : ''
    const pic = $(board, 10684).querySelector('img')
    if (pic) {
      pic.dataset.original ||= pic.src
      pic.src = item?.image || pic.dataset.original
      pic.hidden = !item
      click(pic, () => gallery([pic.src], 0, item.image ? item.name : '设计稿示意图'))
    }
    for (const [i, b] of [...list.children].entries())
      b.classList.toggle('picked', item && b.dataset.key === item.id)
  }
  click($(board, 10694), () => {
    if (!current) return notify('请先选择一条文献')
    const a = el('a', 'pill', '打开原文 ↗')
    if (/^https?:\/\//i.test(current.url)) {
      a.href = current.url
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
    modal(
      current.name,
      current.summary || current.description,
      current.tags?.join(' · '),
      a.href ? a : '暂未关联原文文件。'
    )
  })
  function draw() {
    const term = input.value.trim().toLowerCase()
    const found = docs.filter(
      (d) =>
        (!kind || kind === d.type) &&
        (!region.value || region.value === area(d)) &&
        title(d).toLowerCase().includes(term)
    )
    if (sort) found.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
    for (const [id, type] of Object.entries(kinds)) $(board, +id).classList.toggle('picked', type === kind)
    list.replaceChildren()
    $(board, 10676).textContent = '共 ' + found.length + ' 份资源  /  ' + (kind || '文献与课题基因谱系')
    for (const item of found) {
      const b = button('', () => selectDoc(item), 'document')
      b.dataset.key = item.id
      const labels = el('div')
      labels.append(el('strong', '', item.name), el('small', '', item.description))
      b.append(
        el('span', 'format', item.format || (item.type === '文献资料' ? 'PDF' : '谱系')),
        labels,
        el('span', 'tags', item.tags?.join(' / ')),
        el('span', '', '›')
      )
      list.append(b)
    }
    if (!found.length) list.append(el('p', 'empty', '未找到匹配的文献，试试其他关键词。'))
    selectDoc(found[0])
  }
  draw()
}
export function genePages(board, frame, go) {
  const key = keyOf(frame)
  for (const n of flat(frame)) {
    const action = menu[n.name]
    if (!action) continue
    const b = $(board, n.id)
    if ([10565, 10566, 10567, 10709, 10710, 10711, 10746, 10747, 10748].includes(+keyOf(n))) {
      const text = b.querySelector('.text')
      text.textContent = action[1]
      text.style.textAlign = 'center'
    }
    if (!n.actions?.ON_CLICK) click(b, () => go(action[0]))
  }
  if (key === '10557') {
    for (let i = 10587; i <= 10591; i++) {
      const b = $(board, i)
      click(b, () => {
        queryTag = b.textContent.slice(0, 2)
        go(10647)
      })
    }
    for (let i = 10627; i <= 10629; i++) {
      const item = data.buildings[i - 10627],
        b = $(board, i)
      if (!item) {
        b.hidden = true
        continue
      }
      const row = [...b.querySelectorAll('.text')]
      if (row[0]) row[0].textContent = item.name
      if (row[1]) row[1].textContent = item.location
      if (b.querySelector('img') && item.image) b.querySelector('img').src = item.image
      click(b, () => showBuilding(item, go))
    }
    click($(board, 10618), () => go(10713))
  }
  if (key === '10647') documents(board, go)
  if (key === '10713') buildingGrid(board, frame, go)
  if (key === '10324') {
    const photos = frame.children.filter((x) => x.src)
    photos.forEach((n, i) =>
      click(
        $(board, n.id),
        () =>
          gallery(
            photos.map((p) => p.src),
            i,
            texts(frame)[0]
          ),
        '查看图片 ' + (i + 1)
      )
    )
    click($(board, '293:2720'), () => sectionMenu(go))
  }
}
