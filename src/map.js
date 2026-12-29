import L from 'leaflet'
import china from '../public/geo/china.json'
import fujian from '../public/geo/fujian.json'
import { config, data, entry } from './api.js'
import { button, el, choice, click, notify, modal, img, $ } from './ui.js'
import { fid, keyOf } from './shared.js'
export const provinces = china.features.filter((f) => f.properties.name)
const nearNames = { 泉州市: 10290, 厦门市: 10290, 漳州市: 10290, 龙岩市: 10307 }
const props = (feature) => feature.properties
export const shortName = (name) => name.replace(/特别行政区|(?:壮族|回族|维吾尔)?自治区|省|市/g, '')
export function chooseProvince(go) {
  choice(
    '选择省级地区',
    provinces.map((f) => [props(f).name, () => selectProvince(props(f).adcode, go)])
  )
}
export function selectProvince(code, go) {
  if (data.provinces?.[code]?.frame) go(data.provinces[code].frame)
  else if (String(code) === '350000') go(9810)
  else go('province/' + code)
}
export function showMap(host, board, frame, go, signal, detailCode) {
  const mapLayer = el('div', 'map')
  mapLayer.setAttribute('aria-label', '可拖动和缩放的省级地图')
  host.prepend(mapLayer)
  const key = keyOf(frame)
  const near = key !== '9862' && !detailCode
  $(board, frame.children[0].id)?.remove()
  $(board, 9907)?.remove()
  $(board, 9880)?.remove()
  const opt = {
    attributionControl: false,
    zoomControl: false,
    zoomSnap: 0.1,
    zoomDelta: 0.5,
    minZoom: 3,
    maxZoom: 17,
    maxBounds: [
      [0, 48],
      [62, 161]
    ],
    maxBoundsViscosity: 0.9,
    keyboard: true,
    preferCanvas: false
  }
  const map = L.map(mapLayer, opt)
  const detail = provinces.find((x) => String(x.properties.adcode) === detailCode)
  const mobile = window.innerWidth < 760
  const focus = () => {
    map.stop()
    if (detail)
      map.fitBounds(L.geoJSON(detail).getBounds(), {
        animate: false,
        paddingTopLeft: mobile ? [34, 130] : [390, 160],
        paddingBottomRight: mobile ? [34, 230] : [80, 90],
        maxZoom: 9
      })
    else if (near)
      map.fitBounds(
        [
          [23.4, 115.9],
          [28.4, 120.6]
        ],
        { animate: false, paddingTopLeft: mobile ? [20, 195] : [180, 94], paddingBottomRight: [35, 70] }
      )
    else
      map.fitBounds(
        [
          [17, 72],
          [54, 137]
        ],
        {
          animate: false,
          paddingTopLeft: mobile ? [5, 148] : [135, 115],
          paddingBottomRight: mobile ? [5, 65] : [35, 34]
        }
      )
  }
  focus()
  const tools = el('div', 'map-tools')
  const credit = el('div', 'credits')
  const link = el('a', '', '边界 · DataV')
  link.target = '_blank'
  link.rel = 'noopener'
  link.href = 'https://datav.aliyun.com/portal/school/atlas/area_selector'
  credit.append(link)
  const attribution = el('a', '', config.attribution)
  attribution.href = config.attributionUrl
  attribution.target = '_blank'
  attribution.rel = 'noopener'
  // Only the tile service provides cartography. Regions below are transparent hit areas.
  credit.prepend(attribution)
  if (config.tiles) {
    const tiles = L.tileLayer(config.tiles, { className: 'online', maxZoom: 18, noWrap: true, keepBuffer: 1 })
    let failures = 0
    tiles.on('tileload', () => {
      failures = 0
    })
    tiles.on('tileerror', () => {
      if (++failures === 4 && !signal.aborted) notify('在线地图暂时无法加载，请检查网络。仍可使用「选省」。')
    })
    tiles.addTo(map)
  } else notify('请在 site/config.js 配置在线地图地址。')

  const add = (text, title, fn) => {
    const b = button(text, fn, 'map-tool')
    b.title = title
    b.setAttribute('aria-label', title)
    tools.append(b)
  }
  add('+', '放大', () => map.zoomIn(0.6, { animate: false }))
  add('−', '缩小', () => map.zoomOut(0.6, { animate: false }))
  add('⌖', '复位', focus)
  add('选省', '选择省份', () => chooseProvince(go))
  host.append(credit, tools)
  const base = (f) => {
    const selected = String(f.properties.adcode) === detailCode
    return {
      color: '#41ffd9',
      opacity: selected ? 0.95 : 0,
      weight: selected ? 1.8 : 0.7,
      fillColor: '#3cefc9',
      fillOpacity: selected ? 0.14 : 0,
      interactive: !!f.properties.name
    }
  }
  const openArea = (p) => {
    if (near && nearNames[p.name]) go(nearNames[p.name])
    else if (near && p.level === 'city')
      modal(
        p.name,
        '这座城市的独立村落档案待补充。',
        button('福建省风貌区', () => go(9810))
      )
    else selectProvince(p.adcode, go)
  }
  const addAreas = (features) =>
    L.geoJSON(features, {
      style: base,
      onEachFeature(f, line) {
        const p = props(f)
        if (!p.name) return
        const title = el('span', '', p.name)
        line.bindTooltip(title, { sticky: true, direction: 'top', className: 'area-label' })
        line.on('mouseover', () =>
          line.setStyle({
            fillOpacity: 0.17,
            fillColor: '#41ffd9',
            color: '#41ffd9',
            weight: 1.6,
            opacity: 1
          })
        )
        line.on('mouseout', () => line.setStyle(base(f)))
        line.on('click', () => openArea(p))
        line.on('add', () => {
          const path = line.getElement()
          path?.setAttribute('aria-label', p.name)
          path?.setAttribute('data-area', p.adcode)
        })
      }
    }).addTo(map)
  addAreas(china)
  if (near) addAreas(fujian)
  const obs = new ResizeObserver(() => map.invalidateSize())
  obs.observe(mapLayer)
  signal.addEventListener(
    'abort',
    () => {
      obs.disconnect()
      map.remove()
    },
    { once: true }
  )
  if (detail) {
    const { adcode, name } = detail.properties
    const panel = el('section', 'province-panel')
    const cards = el('div', 'province-cards')
    panel.append(
      button('←  全国总览', () => go(9862), 'back'),
      el('h2', '', name + ' · 建筑谱系'),
      cards
    )
    host.append(panel)
    cards.append(el('p', '', '加载中…'))
    entry('province', adcode, data.provinces?.[adcode], signal)
      .then((res) => {
        if (signal.aborted) return
        const rows = res?.items ?? data.buildings.filter((b) => b.location?.includes(shortName(name)))
        cards.replaceChildren()
        if (res?.summary) cards.append(el('p', '', res.summary))
        for (const item of rows) {
          const b = button(
            item.name,
            () =>
              item.frame
                ? go(item.frame)
                : modal(
                    item.name,
                    item.image && img(item.image),
                    item.description || item.tags || '暂无详情'
                  ),
            'province-card'
          )
          if (item.image) b.prepend(img(item.image))
          cards.append(b)
        }
        const sub = data.regions?.find((r) => r.frame === fid(10079))?.items?.find((r) => r.name === name)
        if (sub?.children?.length && !res?.summary) {
          cards.append(
            el('p', '', sub.children.map((s) => s.name || s).join(' · ')),
            button('查看华东片区技艺 →', () => go(10079), 'link')
          )
        }
        if (!rows.length && !sub) cards.append(el('p', '', '该地区尚未收录村落档案。'))
      })
      .catch(() => cards.replaceChildren(el('p', '', '该地区资料加载失败，请刷新重试。')))
  }
  if (!detail) {
    const picker = $(board, '293:2722')
    if (picker)
      click(picker.parentNode.querySelector('[data-id="293:2722"]'), () => chooseProvince(go), '选择省份')
    click($(board, key === '9862' ? 9874 : 9888), () => (key === '9862' ? focus() : go(9862)), '全国总览')
  }
}

// The legacy clear-screen URL starts on the Fujian map with its annotations hidden.
// Toggling visibility never touches the map instance, view, URL, or browser history.
export function setupMapVisibility(host, initial) {
  const controls = host.querySelectorAll('[data-id="3421:9866"], [data-id="3421:9879"], .mobile-clear')
  function setHidden(hidden) {
    host.classList.toggle('map-cleared', hidden)
    const label = hidden ? '恢复视图' : '清屏显示'
    for (const control of controls) {
      const text = control.querySelector('.text') || control
      text.textContent = label
      control.setAttribute('aria-label', label)
      control.setAttribute('aria-expanded', String(!hidden))
    }
  }
  for (const control of controls) click(control, () => setHidden(!host.classList.contains('map-cleared')))
  setHidden(initial)
}
