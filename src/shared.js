export const flat = (n) => [n, ...(n.children || []).flatMap(flat)]
export const fid = (key) => (typeof key === 'number' ? '3421:' + key : key)
export const byId = (root, key) => flat(root).find((n) => n.id === fid(key))
export const texts = (n) =>
  flat(n)
    .filter((x) => x.text)
    .map((x) => x.text)
export const images = (n) =>
  flat(n)
    .filter((x) => x.src)
    .map((x) => x.src)
export const craftKeys = {
  9908: 'yanwei',
  10048: 'hongwa',
  9943: 'chuding',
  9978: 'huachuang',
  10013: 'huisu'
}
export const keyOf = (n) => n.id.replace(/^3421:/, '')

// Keep editorial corrections in their own file across .fig rebuilds.
export function applyOverrides(catalog, patch) {
  const next = { ...catalog }
  for (const section of ['crafts', 'buildings', 'documents', 'regions']) {
    const table = patch[section] || {}
    next[section] = catalog[section].map((row) => ({ ...row, ...table[row.id || row.frame] }))
  }
  for (const key of ['provinces', 'pages']) next[key] = { ...catalog[key], ...patch[key] }
  return next
}
