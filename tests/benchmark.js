import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { invertSelection, mergeImport } from '../src/utils/bookmarks.js'

// Compare URL matching during an update-only reimport. Input parsing, disk I/O,
// browser UI and Chrome sync are deliberately outside this measurement.
const count = 10000
const list = Array.from({ length: count }, (_, id) => ({
  id, title: 'Old', url: 'https://example.org/bookmark/' + id, tags: [], category: 'Default'
}))
const incoming = list.map(({ id, ...row }) => ({ ...row, title: 'Updated' }))
function previous() {
  const copy = list.slice()
  for (const row of incoming) {
    const i = copy.findIndex(b => b.url === row.url)
    copy[i] = { ...row, id: copy[i].id }
  }
  return copy
}
function current() {
  return mergeImport(list, incoming, true).list
}
function time(fn) {
  const t = performance.now()
  const result = fn()
  const ms = performance.now() - t
  assert.equal(result.length, count)
  result.forEach((row, i) => {
    assert.equal(row.id, i)
    assert.equal(row.title, 'Updated')
    assert.equal(row.url, list[i].url)
  })
  return ms
}
function median(fn) {
  time(fn)
  return Array.from({ length: 5 }, () => time(fn)).sort((a, b) => a - b)[2]
}
const before = median(previous)
const after = median(current)
console.log('Reimport', { count, previousMs: before, currentMs: after, speedup: before / after })

// Invert a half-selected page of results using the original includes/filter loop.
const selected = list.filter(row => row.id % 2 === 0).map(row => row.id)
const selectedSet = new Set(selected)
function previousInvert() {
  let ids = selected.slice()
  for (const row of list) {
    if (ids.includes(row.id)) ids = ids.filter(id => id !== row.id)
    else ids.push(row.id)
  }
  return ids
}
function invertTime(fn) {
  const start = performance.now()
  const result = fn()
  const elapsed = performance.now() - start
  assert.deepEqual([...result], list.filter(row => row.id % 2).map(row => row.id))
  return elapsed
}
function medianInvert(fn) {
  invertTime(fn)
  return Array.from({ length: 5 }, () => invertTime(fn)).sort((a, b) => a - b)[2]
}
const oldTime = medianInvert(previousInvert)
const newTime = medianInvert(() => invertSelection(list, selectedSet))
console.log('Invert selection', { count, previousMs: oldTime, currentMs: newTime, speedup: oldTime / newTime })
