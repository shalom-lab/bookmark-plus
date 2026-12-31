import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronUp, ListFilter } from 'lucide-react'
import { categoryName } from '../../utils/categories.js'

export function color(tag) {
  let hash = 0
  for (const char of tag) hash = (hash * 31 + char.codePointAt(0)) | 0
  return 'tone-' + Math.abs(hash % 6)
}

export function TagFilters({ t, tags, filters, onToggle, clear, active }) {
  const box = useRef(null)
  const [limit, setLimit] = useState(80)
  const [expanded, setExpanded] = useState(false)
  const [overflow, setOverflow] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const resize = new ResizeObserver(() => setOverflow(el.scrollHeight > 55))
    resize.observe(el)
    return () => resize.disconnect()
  }, [tags])
  const visible = tags.slice(0, limit)
  // A tag selected on a result row may be outside the loaded or visible rows.
  for (const tag of filters) if (!visible.includes(tag)) visible.push(tag)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !filters.length) return
    const tag = Array.from(el.children).find(node => node.title === filters.at(-1))
    tag?.scrollIntoView({ block: 'nearest' })
  }, [filters, tags, expanded])
  if (!tags.length && !active) return null
  return <>
    <div className="filter-title">
      {tags.length > 0 && <span>{t.filterByTags} <small>{tags.length}</small></span>}
      {active && <button className="link" onClick={clear}>{t.clearTags}</button>}
      {tags.length > 0 && (overflow || expanded) && <button className="expand" aria-expanded={expanded} title={t.filterByTags}
        onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp /> : <ChevronDown />}</button>}
    </div>
    <div ref={box} className={'filters' + (expanded ? ' expanded' : '')} aria-label={t.filterByTags}
      onScroll={e => {
        const el = e.currentTarget
        if (limit < tags.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 40) setLimit(limit + 80)
      }}>
      {visible.map(tag => <button className={color(tag)} title={tag} key={tag}
        aria-pressed={filters.includes(tag)} onClick={() => onToggle(tag)}>
        <span>{tag}</span>{filters.includes(tag) && <Check />}
      </button>)}
    </div>
  </>
}

export function CategoryBar({ t, catalog, value, onChange, total }) {
  const strip = useRef(null)
  const categories = catalog.options.filter(c => catalog.counts.has(c))
  if (value && !catalog.counts.has(value)) categories.push(value)
  useEffect(() => {
    const bar = strip.current
    const selected = bar.querySelector('[aria-pressed=true]')
    if (!value) bar.scrollLeft = 0
    else selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value, catalog])
  const name = c => c ? categoryName(c, t) : t.allBookmarks
  return <div className="category-bar">
    <div className="category-strip" ref={strip} aria-label={t.category}>
      {['', ...categories].map(c =>
        <button key={c} title={name(c)} aria-pressed={value === c} onClick={() => onChange(c)}>{name(c)}</button>
      )}
    </div>
    {!!categories.length && <div className="category-jump" title={t.category}>
      <ListFilter />
      <select aria-label={t.category} value={value} onChange={e => onChange(e.target.value)}>
        {['', ...categories].map(c => <option key={c} value={c}>
          {name(c)} · {c ? catalog.counts.get(c) || 0 : total}
        </option>)}
      </select>
    </div>}
  </div>
}
