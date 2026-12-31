import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { changeBookmark, normalizeList, normalizeSettings, parseImport, mergeImport, removeBookmarks } from '../src/utils/bookmarks.js'
import { readLibrary, updateLibrary, splitIntoChunks, setSettings } from '../src/utils/bookmarksStorage.js'
import { catalog, findCategory, moveLines, parseCategories } from '../src/utils/categories.js'
import { normalizeUserUrlInput as url } from '../src/utils/urlSafety.js'

const row = { id: 1, url: 'https://example.org/', title: '书签', category: 'Default', tags: [], rating: 3 }
const meta = 'bm_chunks_v1_meta'
const chunk = 'bm_chunks_v1_0'
let local, sync
const area = data => ({
  async get() { return structuredClone(data) },
  async set(values) { Object.assign(data, structuredClone(values)) },
  async remove(keys) { keys.forEach(key => delete data[key]) }
})

beforeEach(() => {
  local = {}
  sync = {}
  globalThis.chrome = { storage: { local: area(local), sync: area(sync) } }
  let queue = Promise.resolve()
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request(name, fn) {
      queue = queue.then(fn, fn)
      return queue
    }
  } })
})

test('legacy sync is not shadowed by absent or empty local data', async () => {
  sync.bookmarks = [row]
  assert.deepEqual((await readLibrary()).list, [row])
  local.bookmarks = []
  assert.deepEqual((await readLibrary()).list, [row])
  await updateLibrary(list => list)
  assert.equal(sync.bookmarks, undefined)
  assert.deepEqual(sync[chunk], [row])
})

test('newer empty library represents intentional deletion', async () => {
  local.bookmarks = [row]
  local.bookmarks_meta = { updatedAt: 5 }
  sync[meta] = { n: 0, updatedAt: 6 }
  assert.deepEqual((await readLibrary()).list, [])
})

test('partial or corrupt sync never replaces a good copy', async () => {
  sync[meta] = { n: 1, updatedAt: 5 }
  await assert.rejects(readLibrary())
  local.bookmarks = [row]
  assert.equal((await readLibrary()).localOnly, true)
  sync[chunk] = [row]
  await updateLibrary(list => list)
  sync[chunk][0].title = 'different generation'
  assert.deepEqual(await readLibrary(), { list: [row], localOnly: true })
})

test('local write failure does not publish', async () => {
  chrome.storage.local.set = async () => { throw new Error('full') }
  await assert.rejects(updateLibrary(() => [row]))
  assert.deepEqual(sync, {})
})

test('sync read and write failures preserve local edits and warn', async () => {
  sync.bookmarks = [row]
  chrome.storage.sync.set = async () => { throw new Error('quota') }
  assert.equal((await updateLibrary(() => [])).localOnly, true)
  assert.deepEqual(sync.bookmarks, [row])
  chrome.storage.sync.get = async () => { throw new Error('offline') }
  assert.deepEqual(await readLibrary(), { list: [], localOnly: true })
})

test('unsynced edits survive a newer remote snapshot', async () => {
  local.bookmarks = [row]
  local.bookmarks_meta = { pending: true, updatedAt: 10 }
  sync[meta] = { n: 0, updatedAt: 11 }
  assert.deepEqual(await readLibrary(), { list: [row], localOnly: true })
})

test('sync counts UTF-8 bytes, preserves order and removes unused chunks', async () => {
  const rows = Array.from({ length: 100 }, (_, id) => ({ ...row, id, title: '测试🌐'.repeat(50) }))
  const chunks = splitIntoChunks(rows)
  assert.deepEqual(chunks.flat(), rows)
  for (const part of chunks) assert.ok(Buffer.byteLength(JSON.stringify(part)) + 32 < 8192)
  await updateLibrary(() => rows)
  assert.deepEqual((await readLibrary()).list, rows)
  await updateLibrary(() => [])
  assert.deepEqual(Object.keys(sync), [meta])
  const large = { ...row, title: '测'.repeat(5000) }
  assert.equal((await updateLibrary(() => [large])).localOnly, true)
  assert.deepEqual((await readLibrary()).list, [large])
})

test('concurrent edits serialize read-modify-write and reject stale deletes', async () => {
  await Promise.all([1, 2].map(id => updateLibrary(list => [...list, { ...row, id }])))
  assert.equal(local.bookmarks.length, 2)
  await assert.rejects(updateLibrary(list => removeBookmarks(list, [{ ...row, title: 'changed' }])), /stale/)
})

test('import 5000 records without ID collisions or loss of timestamps', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({ ...row, url: 'example.org/' + i, createdAt: '2020-01-01' }))
  const parsed = parseImport(JSON.stringify(rows), 'Default')
  const result = mergeImport([], parsed.rows, false)
  assert.equal(new Set(result.list.map(r => r.id)).size, 5000)
  assert.equal(result.list[0].createdAt, '2020-01-01')
  assert.equal(mergeImport(result.list, parsed.rows, false).added, 0)
})

test('import cleans labels, skips invalid rows and handles duplicate URLs explicitly', () => {
  const parsed = parseImport('\uFEFF' + JSON.stringify([null, { ...row, url: 'data:abc' }, row,
    { ...row, title: ' new ', url: 'example.org', tags: [null, ' a ', 'a', {}], rating: 10 }]), 'Default')
  assert.equal(parsed.skipped, 3)
  assert.deepEqual(parsed.rows[0].tags, ['a'])
  assert.equal(parsed.rows[0].rating, 5)
  assert.equal(mergeImport([row], parsed.rows, false).list[0].title, row.title)
  const updated = mergeImport([row], parsed.rows, true).list[0]
  assert.equal(updated.title, 'new')
  assert.equal(updated.id, 1)
  assert.throws(() => parseImport('{}'))
})

test('old duplicate IDs are repaired and deletion targets only the selected row', () => {
  const rows = [row, { ...row, url: 'https://other.org/' }, { ...row, id: undefined }]
  const list = normalizeList(rows)
  assert.equal(new Set(list.map(r => r.id)).size, 3)
  assert.deepEqual(removeBookmarks(normalizeList(rows), [list[1]]), [list[0], list[2]])
})

test('rejects invalid links, blank titles, duplicate edits and handles host ports', () => {
  for (const value of [null, 1, 'data:x', 'javascript:alert(1)', 'javascript:123', 'file:///a', 'https://a@b', '/a', 'vbscript:x']) {
    assert.equal(url(value), null)
  }
  assert.equal(url('localhost:3000/a'), 'https://localhost:3000/a')
  assert.throws(() => changeBookmark([row], { ...row, url: 'example.org' }), /duplicateBookmark/)
  assert.throws(() => changeBookmark([], { ...row, title: ' ' }), /titleRequired/)
  assert.equal(changeBookmark([row], { ...row, title: 'edited' }, row)[0].id, 1)
})

test('default category must exist', () => {
  const settings = normalizeSettings({ categories: [' Work ', 'Work', null, ''], defaultCategory: 'missing' })
  assert.deepEqual(settings, { language: 'zh', categories: ['Work'], defaultCategory: 'Work' })
})

test('category order, extra categories and localized duplicate checks', () => {
  const categories = ['Default', '开发', 'Design']
  const moved = parseCategories('  Design  \r\n 默认\r\n   \n开发\nDesign\nDefault', '默认')
  assert.deepEqual(moved, ['Design', ...categories.slice(0, 2)])
  assert.deepEqual(parseCategories(' \n \r\n', '默认'), [])
  assert.deepEqual(parseCategories('Default\n默认\n A, B \nA', 'Default'), ['Default','默认','A, B','A'])
  const index = catalog(moved, [row, { category: '导入' }, { category: '导入' }])
  assert.deepEqual(index.options, [...moved, '导入'])
  assert.equal(index.counts.get('导入'), 2)
  assert.equal(findCategory(index.options, '  默认 ', {defaultLabel:'默认'}), 'Default')
  assert.equal(findCategory(index.options, 'design', {defaultLabel:'默认'}), 'Design')
})

test('move one or more whole lines, including first, last and empty lines', () => {
  const text = 'a\nbb\nccc\nlast'
  assert.equal(moveLines(text, 0, 0, -1), undefined)
  assert.equal(moveLines(text, text.length, text.length, 1), undefined)
  assert.deepEqual(moveLines(text, 1, 1, 1), { text: 'bb\na\nccc\nlast', offset: 3 })
  assert.deepEqual(moveLines(text, 2, 9, -1), { text: 'bb\nccc\na\nlast', offset: -2 })
  assert.deepEqual(moveLines(text, 2, 9, 1), { text: 'a\nlast\nbb\nccc', offset: 5 })
  assert.deepEqual(moveLines('\nbb\n', 1, 1, -1), { text: 'bb\n\n', offset: -1 })
})

test('stale settings cannot overwrite another window, failed writes keep the last good order', async () => {
  const before = normalizeSettings({ categories: ['A','B'] })
  sync.settings = { ...before, extra: 1 }
  const next = await setSettings(before, { categories: ['B','A'] })
  assert.equal(next.defaultCategory, 'A')
  assert.equal(sync.settings.extra, 1)
  await assert.rejects(setSettings(before, { language: 'en' }), /stale/)
  chrome.storage.sync.set = async () => { throw new Error('quota') }
  await assert.rejects(setSettings(next, { categories: ['C'] }), /quota/)
  assert.deepEqual(sync.settings, { ...next, extra: 1 })
})

test('repeat reads of a new library or cached legacy data never show false local-only warnings', async () => {
  assert.equal((await readLibrary()).localOnly, false)
  assert.equal((await readLibrary()).localOnly, false)
  sync.bookmarks = [row]
  await readLibrary()
  assert.deepEqual(await readLibrary(), { list: [row], localOnly: false })
  sync.bookmarks = [{ ...row, title: 'changed' }]
  assert.equal((await readLibrary()).list[0].title, 'changed')
  chrome.storage.sync.get = async () => { throw new Error('offline') }
  const fallback = await readLibrary()
  assert.equal(fallback.localOnly, true)
  assert.equal(fallback.list[0].title, 'changed')
})

test('a newer complete remote snapshot remains available after a partial delivery', async () => {
  sync[meta] = { n: 1, updatedAt: 5 }
  sync[chunk] = [row]
  await readLibrary()
  sync[meta] = { n: 2, updatedAt: 6 }
  assert.deepEqual(await readLibrary(), { list: [row], localOnly: true })
})

test('a concurrent edit cannot be overwritten by an old import preview', () => {
  const preview = new Map([[row.url, row]])
  assert.throws(() => mergeImport([{ ...row, title: 'New' }], [row], true, preview), /stale/)
})
