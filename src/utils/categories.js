export function catalog(categories, rows) {
  const counts = new Map()
  for (const row of rows) counts.set(row.category, (counts.get(row.category) || 0) + 1)
  const saved = new Set(categories)
  const extra = [...counts.keys()].filter(c => !saved.has(c))
  return { counts, extra, options: [...categories, ...extra] }
}

export function parseCategories(text, defaultLabel) {
  const names = text.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean)
  return [...new Set(names.map(name => name === defaultLabel ? 'Default' : name))]
}

// Keep the cursor or selection attached to the lines being moved.
export function moveLines(text, start, end, step) {
  const lines = text.split('\n')
  const first = text.slice(0, start).split('\n').length - 1
  const last = text.slice(0, Math.max(start, end - 1)).split('\n').length - 1
  const neighbor = step < 0 ? first - 1 : last + 1
  if (neighbor < 0 || neighbor >= lines.length) return
  const [line] = lines.splice(neighbor, 1)
  lines.splice(step < 0 ? last : first, 0, line)
  return { text: lines.join('\n'), offset: step * (line.length + 1) }
}

export function categoryName(value, t) {
  return value === 'Default' ? t.defaultLabel : value
}

export function findCategory(options, input, t) {
  const key = input.trim().toLowerCase()
  return options.find(c => c === input.trim()) ??
    options.find(c => c.toLowerCase() === key || categoryName(c, t).toLowerCase() === key)
}
