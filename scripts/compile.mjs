import { id, hash } from './fig.mjs'
const round = (value) => Math.round(value * 1000) / 1000
const px = (value) => round(value) + 'px'
const visible = (ps) => (ps || []).filter((p) => p.visible !== false && p.opacity !== 0)
function color(c, opacity = 1) {
  if (!c) return 'transparent'
  const rgb = [c.r, c.g, c.b].map((x) => Math.round(Math.min(Math.max(x, 0), 1) * 255))
  return 'rgba(' + [...rgb, round(c.a * opacity)].join(',') + ')'
}
function gradient(p, w, h) {
  const { m00: a, m01: b, m02: dx, m10: c, m11: d, m12: dy } = p.transform
  const det = a * d - b * c || 1
  const stops = p.stops.map((s) => color(s.color, p.opacity) + ' ' + round(s.position * 100) + '%')
  if (p.type === 'GRADIENT_RADIAL') {
    const cx = (d * (0.5 - dx) - b * (0.5 - dy)) / det,
      cy = (a * (0.5 - dy) - c * (0.5 - dx)) / det
    return 'radial-gradient(ellipse at ' + round(cx * 100) + '% ' + round(cy * 100) + '%,' + stops + ')'
  }
  const angle = (Math.atan2(a / w, -b / h) * 180) / Math.PI
  const start = dx + Math.min(a, 0) + Math.min(b, 0)
  return (
    'linear-gradient(' +
    round(angle) +
    'deg,' +
    p.stops.map(
      (s) =>
        color(s.color, p.opacity) +
        ' ' +
        round((100 * (s.position - start)) / (Math.abs(a) + Math.abs(b))) +
        '%'
    ) +
    ')'
  )
}
// Blob path commands are local to the vector layer. Keep vectors as paths, not bitmaps.
function pathData(blob, scale) {
  if (!blob) return ''
  const bytes = Buffer.from(blob.bytes)
  let pos = 0,
    path = ''
  while (pos < bytes.length) {
    const op = bytes[pos++]
    if (op > 4) return ''
    path += 'ZMLQC'[op]
    for (let j = 0; j < [0, 2, 2, 4, 6][op]; j++) {
      if (pos + 4 > bytes.length) return ''
      path += (j ? ' ' : '') + round(bytes.readFloatLE(pos) * scale)
      pos += 4
    }
  }
  return path
}
function styleFor(n, scale, layer, blobs, media, derivedScale) {
  const { w, h } = layer
  const styles = {},
    backgrounds = []
  const fills = visible(n.fillPaints),
    stroke = visible(n.strokePaints).at(-1)
  const vector = ['VECTOR', 'BOOLEAN_OPERATION', 'LINE', 'STAR', 'REGULAR_POLYGON'].includes(n.type)
  if (n.opacity < 1) styles.opacity = round(n.opacity)
  if (n.type === 'TEXT') {
    layer.text = n.textData?.characters?.replace(/\r/g, '').trimEnd() || ''
    const measured = n.derivedTextData,
      baseline = measured?.baselines?.[0]
    const size = round((n.fontSize || 14) * scale)
    styles.fontSize = px(size)
    const font = n.fontName?.style || ''
    if (/Bold|Heavy|Black/i.test(font)) styles.fontWeight = 600
    else if (/Medium/i.test(font)) styles.fontWeight = 500
    if (/Song|宋|Serif/i.test(n.fontName?.family)) styles.fontFamily = '"Songti SC",serif'
    if (n.letterSpacing?.value)
      styles.letterSpacing = px(
        n.letterSpacing.value * (n.letterSpacing.units === 'PERCENT' ? size / 100 : scale)
      )
    styles.lineHeight = px(baseline?.lineHeight * derivedScale || size * 1.38)
    styles.textAlign =
      { CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' }[n.textAlignHorizontal] || 'left'
    styles.color = color(fills.at(-1)?.color || { r: 1, g: 1, b: 1, a: 1 }, fills.at(-1)?.opacity)
    if ((measured?.baselines?.length || 1) === 1 && !layer.text.includes('\n')) {
      layer.line = true
      styles.lineHeight = px(h)
    } else if (n.textAlignVertical === 'CENTER') styles.alignContent = 'center'
  } else if (vector) {
    layer.paths = []
    for (const [geometry, paint] of [
      [n.fillGeometry, fills.at(-1)],
      [n.strokeGeometry, stroke]
    ]) {
      if (!paint) continue
      for (const g of geometry || []) {
        const d = pathData(blobs[g.commandsBlob], scale)
        if (d)
          layer.paths.push([
            d,
            color(paint.color || paint.stops?.[0]?.color, paint.opacity),
            g.windingRule === 'ODD' ? 'evenodd' : 'nonzero'
          ])
      }
    }
    if (n.type === 'LINE' && !layer.paths.length) {
      styles.height = px(Math.max(1, scale * (n.strokeWeight || 1)))
      styles.background = color(stroke?.color, stroke?.opacity)
    }
  } else {
    for (const p of fills) {
      if (p.image?.hash) {
        const key = hash(p.image.hash)
        media.set(key, p)
        if (p.video?.hash && (n.name.endsWith('.mp4') || p.image.name?.endsWith('.mp4'))) {
          layer.video = 'media/' + hash(p.video.hash) + '.mp4'
        }
        layer.src = 'media/' + key + '.webp'
        if (p.opacity < 1) layer.alpha = round(p.opacity)
        if (p.imageScaleMode === 'FIT') layer.fit = 'contain'
        if (p.imageScaleMode === 'STRETCH' && p.transform) {
          const { m00: a, m01: b, m02: c, m10: d, m11: e, m12: f } = p.transform
          const k = a * e - b * d
          if (k && w && h)
            layer.crop = [
              e / k,
              (-d * h) / w / k,
              (-b * w) / h / k,
              a / k,
              (w * (b * f - e * c)) / k,
              (h * (d * c - a * f)) / k
            ].map(round)
        }
        backgrounds.length = 0
      }
      if (p.type === 'SOLID') {
        const c = color(p.color, p.opacity)
        backgrounds.unshift('linear-gradient(' + c + ',' + c + ')')
      } else if (p.stops?.length) backgrounds.unshift(gradient(p, w, h))
    }
    if (backgrounds.length) {
      if (layer.src) layer.overlay = backgrounds.join(',')
      else styles.background = backgrounds.join(',')
    }
    if (n.type === 'ELLIPSE') styles.borderRadius = '50%'
    else if (n.rectangleCornerRadiiIndependent)
      styles.borderRadius = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']
        .map((x) => px((n['rectangle' + x + 'CornerRadius'] || 0) * scale))
        .join(' ')
    else if (n.cornerRadius) styles.borderRadius = px(n.cornerRadius * scale)
    const shadow = []
    if (stroke && n.strokeWeight) {
      const sw = n.strokeWeight * scale
      const sc = color(stroke.color || stroke.stops?.[0]?.color, stroke.opacity * Math.min(sw, 1))
      if (n.dashPattern?.length) styles.outline = '1px dashed ' + sc
      else
        shadow.push((n.strokeAlign === 'INSIDE' ? 'inset ' : '') + '0 0 0 ' + px(Math.max(1, sw)) + ' ' + sc)
    }
    for (const fx of visible(n.effects)) {
      if (['BACKGROUND_BLUR', 'GLASS'].includes(fx.type))
        styles.backdropFilter = 'blur(' + px(Math.min(24, fx.radius * scale * 0.58)) + ')'
      if (fx.type === 'LAYER_BLUR') styles.filter = 'blur(' + px(fx.radius * scale * 0.5) + ')'
      if (['DROP_SHADOW', 'INNER_SHADOW'].includes(fx.type))
        shadow.push(
          (fx.type === 'INNER_SHADOW' ? 'inset ' : '') +
            [fx.offset.x, fx.offset.y, fx.radius, fx.spread || 0].map((x) => px(x * scale)).join(' ') +
            ' ' +
            color(fx.color)
        )
    }
    if (shadow.length) styles.boxShadow = shadow.join(',')
    if (n.scrollDirection && n.scrollDirection !== 'NONE') layer.scroll = n.scrollDirection
    if (!n.frameMaskDisabled && ['FRAME', 'INSTANCE', 'SYMBOL'].includes(n.type)) styles.overflow = 'hidden'
  }
  return styles
}

function links(n) {
  const events = {}
  for (const interaction of n.prototypeInteractions || []) {
    if (interaction.isDeleted) continue
    for (const a of interaction.actions || []) {
      if (!a.transitionNodeID) continue
      events[interaction.event.interactionType] = {
        to: id(a.transitionNodeID),
        type: a.transitionType,
        mode: a.navigationType,
        duration: Math.round((a.transitionDuration ?? 0.3) * 1000),
        easing: a.easingFunction?.map(round)
      }
    }
  }
  return events
}
export function compileDesign(design) {
  const { nodes, children, page, blobs } = design
  const media = new Map(),
    frames = [],
    warnings = []
  const layouts = children(page).filter(
    (n) => n.visible !== false && n.type === 'FRAME' && n.size.x >= 1000 && n.size.y >= 500
  )
  function compile(base, scale = 1, contexts = [], depth = 0) {
    if (depth > 48) throw Error('组件嵌套层级异常')
    const key = id(base.guid)
    let n = { ...base },
      ds = scale,
      ts = scale,
      sz = scale
    // Inner master overrides are applied first. The outer instance wins.
    for (const ctx of contexts) {
      const path = ctx.prefix + key
      const over = ctx.over.get(path),
        derived = ctx.derived.get(path)
      for (const ref of n.componentPropRefs || []) {
        const prop = ctx.props.get(id(ref.defID))
        if (prop?.textValue) n.textData = prop.textValue
        if (prop?.boolValue !== undefined) n.visible = prop.boolValue
      }
      if (over) {
        if (over.overriddenSymbolID) n.symbolData = { ...n.symbolData, symbolID: over.overriddenSymbolID }
        Object.assign(n, over)
        if (over.size) sz = ctx.scale
        if (over.transform) ts = ctx.scale
      }
      if (derived) {
        if (derived.transform) {
          n.transform = derived.transform
          ts = ctx.scale
        }
        if (derived.size) {
          n.size = derived.size
          sz = ctx.scale
        }
        if (derived.derivedTextData) {
          n.derivedTextData = derived.derivedTextData
          ds = ctx.scale
        }
      }
    }
    if (n.visible === false || !n.size || n.opacity === 0) return
    const { m00: a, m01: b, m02: x, m10: c, m11: d, m12: y } = n.transform
    const l = {
      id: key,
      name: n.name?.slice(0, 48),
      kind: n.type,
      x: round(x * ts),
      y: round(y * ts),
      w: round(n.size.x * sz),
      h: round(n.size.y * sz)
    }
    const rot = [a, c, b, d].map(round)
    if (rot.join() !== '1,0,0,1') l.matrix = rot
    l.css = styleFor(n, scale, l, blobs, media, ds)
    if (n.type === 'TEXT') l.name = base.name?.slice(0, 24)
    const reactions = links(n)
    if (Object.keys(reactions).length) l.actions = reactions
    if (n.type === 'BOOLEAN_OPERATION') return l
    let parent = base
    if (n.type === 'INSTANCE') {
      l.master = id(n.symbolData?.symbolID)
      parent = nodes.get(l.master)
      if (!parent) {
        warnings.push('未找到母版 ' + l.master + ' / ' + n.name)
        return l
      }
      const map = (list) => new Map((list || []).map((v) => [v.guidPath.guids.map(id).join('/'), v]))
      contexts = [
        {
          props: new Map((n.componentPropAssignments || []).map((x) => [id(x.defID), x.value])),
          over: map(n.symbolData.symbolOverrides),
          derived: map(n.derivedSymbolData),
          prefix: '',
          scale
        },
        ...contexts.map((ctx) => ({ ...ctx, prefix: ctx.prefix + key + '/' }))
      ]
      scale *= n.symbolData.uniformScaleFactor || 1
    }
    const contents = children(parent)
      .map((v) => compile(v, scale, contexts, depth + 1))
      .filter(Boolean)
    if (contents.length) l.children = contents
    return l
  }
  for (const frame of layouts) {
    const item = compile(frame)
    item.x = item.y = 0
    frames.push(item)
  }
  return { frames, media, warnings }
}
