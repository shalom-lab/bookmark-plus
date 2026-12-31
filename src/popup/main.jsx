import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Bookmark, BookMarked, Settings2, Star, TriangleAlert } from 'lucide-react'
import locales from './locales/index.js'
import { getSettings, setSettings as persistSettings, listen, readLibrary, updateLibrary } from '../utils/bookmarksStorage.js'
import { normalizeSettings } from '../utils/bookmarks.js'
import { catalog } from '../utils/categories.js'
import { loadConfig } from '../utils/github.js'
import { RepoLink, useFeedback } from './components/Controls.jsx'
import Editor from './components/Editor.jsx'
import Library from './components/Library.jsx'
import Settings from './components/Settings.jsx'
import Transfer from './components/Transfer.jsx'
import Backup from './components/Backup.jsx'
import logo from '../../logo.svg'
import './style.css'

function App() {
  const [tab, setTab] = useState('save')
  const [settings, setSettings] = useState(normalizeSettings())
  const [config, setConfig] = useState(null)
  const [data, setData] = useState({ list: [] })
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [importId, setImportId] = useState(0)
  const [editing, setEditing] = useState(null)
  const revision = useRef(0)
  const writing = useRef(false)
  const t = Object.hasOwn(locales, settings.language) ? locales[settings.language] : locales.zh
  const { ask, notify, feedback } = useFeedback(t)
  const tags = useMemo(() => [...new Set(data.list.flatMap(row => row.tags))], [data.list])
  const categories = useMemo(() => catalog(settings.categories, data.list), [settings.categories, data.list])
  const common = { settings, catalog: categories, updateSettings, updating, list: data.list, busy, save, tags, t, ask, notify }

  async function updateSettings(patch) {
    if (updating) return false
    setUpdating(true)
    try {
      const next = await persistSettings(settings, patch)
      setSettings(next)
      if (patch.language) notify((locales[next.language] || t).settingsSaved)
      return true
    } catch (error) {
      notify(error.message === 'stale' ? t.stale : t.saveFailed, true)
      return false
    } finally {
      setUpdating(false)
    }
  }

  async function refresh() {
    const request = ++revision.current
    try {
      const result = await readLibrary()
      if (request !== revision.current) return
      setData(result)
      setFailed(false)
    } catch {
      if (request === revision.current) setFailed(true)
    }
  }

  async function save(change, message) {
    if (writing.current) return false
    writing.current = true
    setBusy(true)
    try {
      const result = await updateLibrary(change)
      revision.current++
      setData(result)
      setFailed(false)
      notify(result.localOnly ? t.localOnly : message, result.localOnly)
      return true
    } catch (error) {
      notify(Object.hasOwn(t, error.message) ? t[error.message] : t.saveFailed, true)
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    const readSettings = () => getSettings().then(raw => setSettings(normalizeSettings(raw)))
      .catch(() => notify(t.loadFailed, true))
    readSettings()
    loadConfig().then(setConfig).catch(() => notify(t.loadFailed, true))
    refresh()
    return listen(() => { if (!writing.current) refresh() }, readSettings)
  }, [])
  useEffect(() => { document.documentElement.lang = settings.language }, [settings.language])

  function open(name) {
    setTab(name)
    if (name === 'query') requestAnimationFrame(() => document.querySelector('input[type=search]')?.focus())
  }
  const nav = [['save', editing ? t.edit : t.save, Bookmark], ['query', t.query, BookMarked], ['settings', t.settings, Settings2]]
  return <>
    <header>
      <h1><img className="logo" src={logo} alt="" />Bookmark Plus</h1>
      <RepoLink repo={config?.repo} />
      <a className="icon" title="Bookmark Plus · GitHub" aria-label="Bookmark Plus · GitHub"
        href="https://github.com/shalom-lab/bookmark-plus" target="_blank" rel="noreferrer"><Star /></a>
    </header>
    <nav>
      {nav.map(([name, label, Icon]) => <button key={name} aria-pressed={tab === name}
        aria-label={label} title={label} onClick={() => open(name)}><Icon /><span>{label}</span>
        {name === 'query' && <small>{data.list.length}</small>}
      </button>)}
    </nav>
    {(failed || data.localOnly) && <button className="notice" onClick={refresh}>
      <TriangleAlert />{failed ? t.loadFailed : t.localOnly}
    </button>}
    <main>
      <section hidden={tab !== 'save' || !!editing}><Editor {...common} /></section>
      {editing && <section hidden={tab !== 'save'}>
        <Editor key={editing.id} {...common} original={editing} cancel={() => { setEditing(null); open('query') }} />
      </section>}
      <section hidden={tab !== 'query'}>
        <Library key={importId} {...common} edit={row => { setEditing(row); open('save') }}
          add={() => { setEditing(null); open('save') }} />
      </section>
      <section className="settings" hidden={tab !== 'settings'}>
        <Settings {...common} />
        <h2>{t.backup}<small>{data.list.length} · JSON</small></h2>
        <Transfer {...common} onImported={() => { setImportId(id => id + 1); open('query') }} />
        {config ? <Backup {...common} config={config} onConfig={setConfig} /> : t.loadFailed}
      </section>
    </main>
    {feedback}
  </>
}

createRoot(document.getElementById('app')).render(<App />)
