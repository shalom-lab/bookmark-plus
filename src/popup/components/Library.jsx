import { useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronLeft, ChevronRight, Download, Pencil, Search, Star, Trash2 } from 'lucide-react'
import { invertSelection, removeBookmarks } from '../../utils/bookmarks.js'
import { normalizeUserUrlInput } from '../../utils/urlSafety.js'
import { download } from './Transfer.jsx'
import { IconButton } from './Controls.jsx'
import { CategoryBar, TagFilters, color } from './SearchFilters.jsx'
import { categoryName } from '../../utils/categories.js'

const pageSize = 40
function Highlight({ text, words }) {
  if (!words.length) return text
  const lower = text.toLowerCase()
  const hits = words.map(word => [lower.indexOf(word), word.length]).filter(([i]) => i >= 0).sort(([a], [b]) => a - b)
  const parts = []
  let end = 0
  for (const [i, length] of hits) {
    if (i < end) continue
    parts.push(text.slice(end, i), <mark key={i}>{text.slice(i, i + length)}</mark>)
    end = i + length
  }
  return [...parts, text.slice(end)]
}

export default function Library({ t, list, tags, catalog, save, busy, edit, ask, add }) {
  const scroll = useRef(null)
  const input = useRef(null)
  const [cursor, setCursor] = useState(-1)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [filters, setFilters] = useState([])
  const [selection, setSelection] = useState(new Set())
  const [page, setPage] = useState(0)
  const index = useMemo(() => list.map(row => ({
    row, text: [row.title, row.url, row.category, row.category === 'Default' ? t.defaultLabel : '', ...row.tags].join(' ').toLowerCase()
  })), [list, t.defaultLabel])
  const words = useMemo(() => [...new Set(search.trim().toLowerCase().split(/\s+/).filter(Boolean))], [search])
  const results = useMemo(() => {
    const found = index.filter(({ row, text }) => (!category || row.category === category)
      && words.every(word => text.includes(word))).map(entry => entry.row)
    if (!words.length) return found
    const titles = [], others = []
    for (const row of found) {
      const title = row.title.toLowerCase()
      if (words.every(w => title.includes(w))) titles.push(row)
      else others.push(row)
    }
    return [...titles, ...others]
  }, [index, category, words])
  const available = useMemo(() => {
    const included = category || words.length ? new Set(results.flatMap(row => row.tags)) : null
    if (!included && !filters.length) return tags
    const choices = included ? tags.filter(tag => included.has(tag) || filters.includes(tag)) : tags
    return [...choices, ...filters.filter(tag => !choices.includes(tag))]
  }, [category, words, tags, results, filters])
  const matches = useMemo(() => filters.length
    ? results.filter(row => filters.some(tag => row.tags.includes(tag))) : results, [results, filters])
  const selected = selection.size ? matches.filter(row => selection.has(row.id)) : []
  const all = matches.length > 0 && selected.length === matches.length
  const pages = Math.ceil(matches.length / pageSize)
  const current = Math.min(page, Math.max(0, pages - 1))
  const start = current * pageSize

  function changePage(n) {
    setCursor(-1)
    setPage(n)
    scroll.current.scrollTop = 0
  }
  function resetSelection() {
    setSelection(new Set())
    changePage(0)
  }
  function resetFilters() {
    setSearch('')
    setCategory('')
    setFilters([])
    resetSelection()
  }
  function toggleTag(tag) {
    setFilters(filters.includes(tag) ? filters.filter(v => v !== tag) : [...filters, tag])
    resetSelection()
  }
  function navigate(e) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      resetFilters()
      return
    }
    if (!matches.length || !['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return
    e.preventDefault()
    if (e.key === 'Enter') {
      scroll.current.querySelectorAll('.details a')[Math.max(0, cursor - start)]?.click()
      return
    }
    const step = e.key === 'ArrowDown' ? 1 : -1
    const next = cursor < 0 ? start : Math.max(0, Math.min(matches.length - 1, cursor + step))
    setCursor(next)
    setPage(Math.floor(next / pageSize))
    requestAnimationFrame(() => scroll.current?.querySelector('.current')?.scrollIntoView({ block: 'nearest' }))
  }
  function toggle(id) {
    const next = new Set(selection)
    if (!next.delete(id)) next.add(id)
    setSelection(next)
  }

  async function remove(rows) {
    const single = rows.length === 1
    if (!await ask({
      title: single ? t.deleteBookmarkConfirm : t.deleteSelectedConfirm,
      detail: single ? rows[0].title + '\n' + rows[0].url : rows.length + ' ' + t.bookmarksWillBeDeleted,
      action: t.delete, danger: true
    })) return
    if (await save(data => removeBookmarks(data, rows), single ? t.bookmarkDeleted : t.bookmarksDeleted)) {
      setSelection(new Set())
      if (rows.length === matches.length) resetFilters()
    }
  }

  return <div className="library">
    <div className="search">
      <span className="input-icon"><Search /><input ref={input} type="search" onKeyDown={navigate} onBlur={() => setCursor(-1)} aria-label={t.search}
        placeholder={t.searchPlaceholder} value={search} onChange={e => { setSearch(e.target.value); resetSelection() }} /></span>
    </div>
    <TagFilters tags={available} t={t} filters={filters} onToggle={toggleTag}
      active={!!(category || words.length || filters.length)}
      clear={() => { resetFilters(); input.current.focus() }} />
    <CategoryBar t={t} catalog={catalog} value={category} total={list.length}
      onChange={name => { setCategory(name); resetSelection() }} />
    <div className="toolbar">
      <input id="select-all" type="checkbox" checked={all} aria-label={all ? t.unselectAll : t.selectAll}
        title={all ? t.unselectAll : t.selectAll} disabled={!matches.length}
        ref={el => { if (el) el.indeterminate = !!selected.length && !all }}
        onChange={() => setSelection(new Set(all ? [] : matches.map(row => row.id)))} />
      <label htmlFor="select-all" className="count">{selected.length ? t.selected + ' ' + selected.length : t.selectAll}</label>
      {!selected.length && <small>{matches.length}{matches.length !== list.length && ' / ' + list.length}</small>}
      {selected.length > 0 && <>
        <IconButton label={t.invertSelection} onClick={() => setSelection(invertSelection(matches, selection))}>
          <ArrowLeftRight />
        </IconButton>
        <IconButton label={t.exportBookmarks} onClick={() => download(selected)}><Download /></IconButton>
        <IconButton label={t.deleteSelectedConfirm} disabled={busy} onClick={() => remove(selected)}><Trash2 /></IconButton>
      </>}
    </div>
    <div className="rows" ref={scroll}>
      {!matches.length && <div className="empty"><Search />{t.noBookmarksFound}
        <button className="link" onClick={list.length ? resetFilters : add}>{list.length ? t.clear : t.saveBookmark}</button>
      </div>}
      {matches.slice(start, start + pageSize).map((row, i) => {
        const href = normalizeUserUrlInput(row.url)
        const host = href ? new URL(href).host : t.invalidUrl
        const pathMatch = words.find(w => href?.toLowerCase().includes(w) && !host.toLowerCase().includes(w) && !row.title.toLowerCase().includes(w))
        const label = pathMatch ? href.slice(Math.max(0, href.toLowerCase().indexOf(pathMatch) - 5)) : host
        return <div className={'row' + (start + i === cursor ? ' current' : '')} key={typeof row.id + row.id}>
          <input type="checkbox" aria-label={row.title} checked={selection.has(row.id)} onChange={() => toggle(row.id)} />
          <div className="details">
            <a title={row.url} href={href || undefined} rel="noreferrer" target="_blank"><Highlight text={row.title || row.url} words={words} /></a>
            <div className="meta" title={[row.category, ...row.tags].join(' · ')}>
              <span><Highlight text={label} words={words} /></span>
              {!category && <span className="row-category"><Highlight text={categoryName(row.category, t)} words={words} /></span>}
              {row.rating > 0 && <span className="score"><Star />{row.rating}</span>}
              {row.tags.slice(0, 4).map(tag => <button className={'mini ' + color(tag)} key={tag}
                title={tag} aria-label={t.filterByTags + ' · ' + tag} aria-pressed={filters.includes(tag)}
                onClick={() => toggleTag(tag)}><Highlight text={tag} words={words} /></button>)}
            </div>
          </div>
          <div className="actions">
            <IconButton label={t.editBookmark} onClick={() => edit(row)}><Pencil /></IconButton>
            <IconButton label={t.deleteBookmark} disabled={busy} onClick={() => remove([row])}><Trash2 /></IconButton>
          </div>
        </div>
      })}
    </div>
    {pages > 1 && <div className="pager">
      <IconButton label="←" disabled={!current} onClick={() => changePage(current - 1)}><ChevronLeft /></IconButton>
      {current + 1} / {pages}
      <IconButton label="→" disabled={current + 1 === pages} onClick={() => changePage(current + 1)}><ChevronRight /></IconButton>
    </div>}
  </div>
}
