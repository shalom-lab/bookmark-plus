import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import manifest from '../manifest.json' with { type: 'json' }
import pkg from '../package.json' with { type: 'json' }

export function packageExtension(root, tag) {
  const { version, icons, action, background } = manifest
  if (version !== pkg.version || (tag && tag !== 'v' + version)) throw Error('Tag / manifest / package version mismatch')
  const required = new Set(['manifest.json', action.default_popup, background.service_worker,
    ...Object.values(icons), ...Object.values(action.default_icon)])
  const files = {}
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue
    const path = join(file.parentPath, file.name)
    const name = relative(root, path).replaceAll('\\', '/')
    if (!file.isFile() || (!required.delete(name) && !/^assets\/(popup|github)-[\w-]+\.(js|css)$/.test(name))) {
      throw Error('Unexpected extension file: ' + name)
    }
    files[name] = readFileSync(path)
  }
  if (required.size || !isDeepStrictEqual(JSON.parse(files['manifest.json']), manifest)) throw Error('Missing files or stale manifest')
  const html = files[action.default_popup].toString()
  for (const file of html.matchAll(/(?:href|src)="\/?(assets\/[^"]+)"/g)) {
    if (!files[file[1]]) throw Error('Missing popup asset')
  }
  if (!Object.keys(files).some(name => /^assets\/popup-.*\.js$/.test(name))) throw Error('Missing popup script')
  return zipSync(files, { level: 9, mtime: new Date(2000, 0, 1) })
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const zip = packageExtension('dist', process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : '')
  const file = 'bookmark-plus-' + manifest.version + '.zip'
  writeFileSync(file, zip)
  console.log(createHash('sha256').update(zip).digest('hex'), file)
}
