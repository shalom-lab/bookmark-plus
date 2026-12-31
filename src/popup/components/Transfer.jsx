import { useRef } from 'react'
import { Download, FileUp } from 'lucide-react'
import { importPositions, parseImport, mergeImport } from '../../utils/bookmarks.js'
import { dateStamp } from '../../utils/github.js'

export function download(rows) {
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'bookmarks-' + dateStamp() + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export default function Transfer({ t, list, settings, save, busy, ask, notify, onImported }) {
  const file = useRef(null)
  async function importFile(e) {
    const input = e.target.files[0]
    e.target.value = ''
    if (!input) return
    let parsed
    try {
      parsed = parseImport(await input.text(), settings.defaultCategory)
    } catch {
      return notify(t.importError, true)
    }
    const preview = new Map()
    for (const [url, index] of importPositions(list, parsed.rows)) preview.set(url, list[index])
    const duplicates = preview.size
    const added = parsed.rows.length - duplicates
    let overwrite = false
    if (duplicates) {
      overwrite = await ask({
        title: t.importBookmarks, detail: t.overwrite.replace('{n}', duplicates) + '\n' + t.add + ' · ' + added,
        action: t.confirm, danger: true
      })
      if (!overwrite) return
    }
    const summary = [t.bookmarksImported.replace('{count}', added),
      duplicates && t.edit + ' · ' + duplicates, parsed.skipped && t.skipped + ' · ' + parsed.skipped]
    const ok = await save(data => mergeImport(data, parsed.rows, overwrite, preview).list,
      summary.filter(Boolean).join(' / '))
    if (ok) onImported()
  }

  return <div className="transfer">
    <input ref={file} hidden type="file" accept=".json,application/json" onChange={importFile} />
    <button disabled={busy} onClick={() => file.current.click()}><FileUp />{t.importBookmarks}</button>
    <button disabled={!list.length} onClick={() => download(list)}><Download />{t.exportAll}</button>
  </div>
}
