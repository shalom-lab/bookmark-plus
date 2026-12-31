import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Plus } from 'lucide-react'
import { Select } from './Controls.jsx'
import { moveLines, parseCategories } from '../../utils/categories.js'

const languages = {
  zh: '中文', en: 'English', ja: '日本語', ko: '한국어', fr: 'Français', de: 'Deutsch', es: 'Español',
  pt: 'Português', it: 'Italiano', ru: 'Русский', nl: 'Nederlands', tr: 'Türkçe', vi: 'Tiếng Việt', id: 'Bahasa Indonesia'
}

export default function Settings({ settings, catalog, updateSettings, updating, notify, ask, t }) {
  const [draft, setDraft] = useState(null)
  const field = useRef(null)
  const gutter = useRef(null)
  // Preserve the stored Default key, even when the language changes during editing.
  const alias = draft?.alias ?? (catalog.options.includes('Default') && !catalog.options.includes(t.defaultLabel)
    ? t.defaultLabel : 'Default')
  const display = name => name === 'Default' ? alias : name
  const original = settings.categories.map(display).join('\n')
  const text = draft?.text ?? original
  const categories = draft ? parseCategories(text, alias) : settings.categories
  const selected = draft?.selected ?? settings.defaultCategory
  const defaultCategory = categories.includes(selected) ? selected : categories[0] || ''
  const extras = catalog.extra.filter(name => !categories.includes(name))
  const changed = draft && (JSON.stringify(draft.base.categories) !== JSON.stringify(settings.categories)
    || draft.base.defaultCategory !== settings.defaultCategory)

  function edit(values) {
    const next = { text, selected, alias, base: draft?.base ?? settings, ...values }
    setDraft(next.text === original && next.selected === settings.defaultCategory ? null : next)
  }

  async function save() {
    if (!draft || !categories.length || updating || changed) return
    const removed = settings.categories.filter(name => !categories.includes(name))
    if (removed.length && !await ask({
      title: t.deleteCategory, detail: removed.map(display).join(' · ') + '\n\n' + t.keepBookmarks,
      action: t.save, danger: true
    })) return
    if (await updateSettings({ categories, defaultCategory })) {
      setDraft(null)
      notify(t.settingsSaved)
    }
  }

  function add(name) {
    const value = text + (text && !text.endsWith('\n') ? '\n' : '') + display(name)
    flushSync(() => edit({ text: value }))
    const el = field.current
    el.focus()
    el.setSelectionRange(value.length, value.length)
    el.scrollTop = el.scrollHeight
  }

  function keyDown(e) {
    if (e.nativeEvent.isComposing || updating) return
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      return save()
    }
    if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const el = e.currentTarget
    const { selectionStart: start, selectionEnd: end, selectionDirection, scrollTop } = el
    const moved = moveLines(text, start, end, e.key === 'ArrowUp' ? -1 : 1)
    if (!moved) return
    // Restore the cursor before the next key repeat, even when two events share a frame.
    flushSync(() => edit({ text: moved.text }))
    el.setSelectionRange(start + moved.offset, end + moved.offset, selectionDirection)
    const caret = selectionDirection === 'backward' ? el.selectionStart : el.selectionEnd
    const row = moved.text.slice(0, caret).split('\n').length - 1
    const height = parseFloat(getComputedStyle(el).lineHeight)
    el.scrollTop = Math.max((row + 1 - el.rows) * height, Math.min(scrollTop, row * height))
  }

  return <div className="preferences">
    <div className="preference-picks">
      <label>{t.language}
        <Select label={t.language} disabled={updating} value={settings.language}
          onChange={e => updateSettings({ language: e.target.value })}>
          {Object.entries(languages).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
        </Select>
      </label>
      <label>{t.defaultCategory}
        <Select label={t.defaultCategory} disabled={updating || !categories.length} value={defaultCategory}
          onChange={e => edit({ selected: e.target.value })}>
          {categories.map(name => <option key={name} value={name}>{display(name)}</option>)}
        </Select>
      </label>
    </div>
    <div className="category-heading">
      <label htmlFor="category-lines">{t.categories}</label><small>{categories.length}</small>
      {extras.length > 0 && <div className="category-source">
        <Plus />{t.fromBookmarks} ({extras.length})
        <select aria-label={t.fromBookmarks} value="" disabled={updating} onChange={e => add(e.target.value)}>
          <option value="" disabled>{t.fromBookmarks}</option>
          {extras.map(name => <option value={name} key={name}>{display(name)} · {catalog.counts.get(name)}</option>)}
        </select>
      </div>}
    </div>
    <div className="category-editor">
      <div className="line-numbers" aria-hidden="true" ref={gutter}>{text.split('\n').map((_, i) => i + 1).join('\n')}</div>
      <textarea id="category-lines" rows={7} wrap="off" spellCheck={false} ref={field} readOnly={updating}
        value={text} placeholder={t.onePerLine} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Control+Enter" aria-describedby="category-hint" aria-invalid={!categories.length}
        onScroll={e => { gutter.current.scrollTop = e.currentTarget.scrollTop }}
        onChange={e => edit({ text: e.target.value })} onKeyDown={keyDown} />
    </div>
    <div className="category-footer">
      <small id="category-hint" role="status">{changed ? t.categoriesChanged : !categories.length ? t.categoryRequired : t.onePerLine}</small>
      {draft && <button className="link" disabled={updating} onClick={() => setDraft(null)}>{t.cancel}</button>}
      <button className="primary" title={t.save + ' (Ctrl+Enter)'} disabled={!draft || !categories.length || updating || changed}
        onClick={save}><Check />{t.save}</button>
    </div>
  </div>
}
