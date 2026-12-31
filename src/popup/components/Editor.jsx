import { useEffect, useState } from 'react'
import { BookmarkPlus, Check, Link2, Plus, Star, X } from 'lucide-react'
import { changeBookmark } from '../../utils/bookmarks.js'
import { normalizeUserUrlInput } from '../../utils/urlSafety.js'
import { categoryName, findCategory } from '../../utils/categories.js'
import { IconButton, Labels, Select } from './Controls.jsx'

export default function Editor({ t, settings, catalog, updateSettings, updating, original, tags, save, cancel, busy, notify }) {
  const blank = { title: '', url: '', category: '', tags: [], rating: 3 }
  const [form, setForm] = useState(original || blank)
  const [hover, setHover] = useState(0)
  const [newCategory, setNewCategory] = useState(null)
  const category = form.category && (catalog.options.includes(form.category) || original?.category === form.category)
    ? form.category : settings.defaultCategory
  const patch = values => setForm(prev => ({ ...prev, ...values }))

  async function createCategory() {
    if (!newCategory?.trim() || updating) return
    const value = findCategory(catalog.options, newCategory, t) || newCategory.trim()
    if (!settings.categories.includes(value) &&
        !await updateSettings({ categories: [...settings.categories, value] })) return
    patch({ category: value })
    setNewCategory(null)
  }

  useEffect(() => {
    if (original || !globalThis.chrome?.tabs) return
    let active = true
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (!active || !normalizeUserUrlInput(tab?.url)) return
      setForm(prev => prev.url || prev.title ? prev : { ...prev, url: tab.url, title: tab.title || '' })
    }).catch(() => {})
    return () => { active = false }
  }, [original])

  async function submit(e) {
    e.preventDefault()
    if (newCategory !== null) return createCategory()
    if (!form.title.trim()) return notify(t.titleRequired, true)
    if (!normalizeUserUrlInput(form.url)) return notify(t.invalidUrl, true)
    const ok = await save(list => changeBookmark(list, { ...form, category }, original), t.bookmarkSaved)
    if (ok) {
      if (original) cancel()
      else setForm(blank)
    }
  }

  return <form className="editor" onSubmit={submit}>
    <fieldset disabled={busy}>
      <label>{t.bookmarkTitle}
        <input value={form.title} placeholder={t.enterTitle} onChange={e => patch({ title: e.target.value })} />
      </label>
      <label>{t.bookmarkUrl}
        <span className="input-icon"><Link2 /><input value={form.url} spellCheck="false" inputMode="url"
          placeholder="https://" onChange={e => patch({ url: e.target.value })} /></span>
      </label>
      <div className="pair">
        <div><div className="label">{t.bookmarkCategory}</div>
          <div className="category-pick">
            {newCategory === null ? <>
              <Select label={t.bookmarkCategory} value={category} onChange={e => patch({ category: e.target.value })}>
                {settings.categories.map(c => <option key={c} value={c}>{categoryName(c, t)}</option>)}
                {!!catalog.extra.length && <optgroup label={t.fromBookmarks}>
                  {catalog.extra.map(c => <option key={c} value={c}>{categoryName(c, t)}</option>)}
                </optgroup>}
              </Select>
              <IconButton label={t.addCategory} onClick={() => setNewCategory('')}><Plus /></IconButton>
            </> : <>
              <input autoFocus aria-label={t.addCategory} placeholder={t.addCategory} value={newCategory}
                readOnly={updating} onChange={e => setNewCategory(e.target.value)} onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Enter') { e.preventDefault(); createCategory() }
                  if (e.key === 'Escape') { e.preventDefault(); setNewCategory(null) }
                }} />
              <IconButton label={t.add} disabled={updating || !newCategory.trim()} onClick={createCategory}><Check /></IconButton>
              <IconButton label={t.cancel} disabled={updating} onClick={() => setNewCategory(null)}><X /></IconButton>
            </>}
          </div>
        </div>
        <div><div className="label">{t.bookmarkRating}</div>
          <div className="stars" role="group" aria-label={t.bookmarkRating} onMouseLeave={() => setHover(0)}>
            {[1,2,3,4,5].map(n => <button key={n} type="button" aria-label={t.bookmarkRating + ' ' + n}
              aria-pressed={form.rating === n} onMouseEnter={() => setHover(n)}
              onClick={() => patch({ rating: form.rating === n ? 0 : n })}>
              <Star className={n <= (hover || form.rating) ? 'lit' : ''} />
            </button>)}
          </div>
        </div>
      </div>
      <div><div className="label">{t.bookmarkTags}</div>
        <Labels label={t.bookmarkTags} values={form.tags} onChange={tags => patch({ tags })}
          placeholder={t.tagHint} remove={t.remove} addLabel={t.add} suggestions={tags} />
      </div>
    </fieldset>
    <div className="buttons footer">
      {original && <button type="button" onClick={cancel} disabled={busy}>{t.cancel}</button>}
      <button className="primary" disabled={busy || newCategory !== null}>{original ? <Check /> : <BookmarkPlus />}
        {original ? t.save : t.saveBookmark}
      </button>
    </div>
  </form>
}
