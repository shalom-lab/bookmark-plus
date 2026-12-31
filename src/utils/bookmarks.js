import { normalizeUserUrlInput } from './urlSafety.js'

export const cleanLabels = values => [...new Set(
  (Array.isArray(values) ? values : []).filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean)
)]

export function normalizeSettings(raw) {
  const categories = cleanLabels(raw?.categories)
  if (!categories.length) categories.push('Default')
  return {
    language: typeof raw?.language === 'string' ? raw.language : 'zh',
    categories,
    defaultCategory: categories.includes(raw?.defaultCategory) ? raw.defaultCategory : categories[0]
  }
}

function fields(row, fallback) {
  return {
    title: typeof row.title === 'string' ? row.title.trim() : '',
    category: typeof row.category === 'string' && row.category.trim() || fallback,
    rating: Math.max(0, Math.min(5, Math.round(Number(row.rating) || 0))),
    tags: cleanLabels(row.tags)
  }
}

// Older imports can contain colliding numeric IDs. Repair deterministically so the
// same row is identifiable on a second read, even before the next write.
export function normalizeList(rows) {
  if (!Array.isArray(rows)) throw new Error('Invalid bookmark list')
  const ids = new Set(rows.map(row => row?.id))
  const seen = new Set()
  return rows.map((row, index) => {
    if (typeof row?.url !== 'string') throw new Error('Invalid bookmark')
    let id = row.id
    if ((!Number.isFinite(id) && !(typeof id === 'string' && id)) || seen.has(id)) {
      id = 'legacy-' + index
      while (ids.has(id)) id += '-'
    }
    seen.add(id)
    return { ...row, ...fields(row, 'Default'), id }
  })
}

export function parseImport(text, fallback) {
  const data = JSON.parse(text.replace(/^\uFEFF/, ''))
  const rows = Array.isArray(data) ? data : [data]
  const valid = new Map()
  for (const row of rows) {
    const url = normalizeUserUrlInput(row?.url)
    if (!url || typeof row.title !== 'string' || !row.title.trim()) continue
    const createdAt = typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt))
      ? row.createdAt : new Date().toISOString()
    valid.set(url, { ...fields(row, fallback), url, createdAt })
  }
  if (!valid.size) throw new Error('No valid bookmarks')
  return { rows: [...valid.values()], skipped: rows.length - valid.size }
}

export function importPositions(list, incoming) {
  // Imported URLs are already canonical. Only parse unmatched legacy spellings.
  const urls = new Set(incoming.map(row => row.url))
  const positions = new Map()
  list.forEach(({ url }, i) => {
    const key = urls.has(url) ? url : normalizeUserUrlInput(url)
    if (urls.has(key)) positions.set(key, i)
  })
  return positions
}

export function mergeImport(list, incoming, overwrite, preview) {
  const positions = importPositions(list, incoming)
  if (preview && (preview.size !== positions.size || [...positions].some(([url, i]) => {
    const before = preview.get(url)
    return before?.id !== list[i].id || !unchanged(before, list[i])
  }))) throw new Error('stale')
  const next = list.slice()
  let added = 0
  let updated = 0
  for (const row of incoming) {
    const index = positions.get(row.url)
    if (index === undefined) {
      next.push({ ...row, id: crypto.randomUUID() })
      added++
    } else if (overwrite) {
      const existing = next[index]
      next[index] = { ...existing, ...row, id: existing.id, createdAt: existing.createdAt || row.createdAt }
      updated++
    }
  }
  return { list: next, added, updated }
}

export function changeBookmark(list, draft, original) {
  const url = normalizeUserUrlInput(draft.url)
  if (!url) throw new Error('invalidUrl')
  if (!draft.title.trim()) throw new Error('titleRequired')
  if (list.some(row => row.id !== original?.id && normalizeUserUrlInput(row.url) === url)) {
    throw new Error('duplicateBookmark')
  }
  const values = { ...fields(draft, 'Default'), url }
  if (!original) return [{ ...values, id: crypto.randomUUID(), createdAt: new Date().toISOString() }, ...list]
  const index = list.findIndex(row => row.id === original.id)
  if (index < 0 || !unchanged(original, list[index])) throw new Error('stale')
  const next = list.slice()
  next[index] = { ...list[index], ...values }
  return next
}

function unchanged(a, b) {
  return ['title', 'url', 'category', 'rating', 'createdAt'].every(key => a[key] === b[key])
    && JSON.stringify(a.tags) === JSON.stringify(b.tags)
}

export function invertSelection(rows, selected) {
  return new Set(rows.filter(row => !selected.has(row.id)).map(row => row.id))
}

export function removeBookmarks(list, selected) {
  const byId = new Map(selected.map(row => [row.id, row]))
  const next = list.filter(row => {
    if (!byId.has(row.id)) return true
    if (!unchanged(byId.get(row.id), row)) throw new Error('stale')
    return false
  })
  if (list.length - next.length !== byId.size) throw new Error('stale')
  return next
}
