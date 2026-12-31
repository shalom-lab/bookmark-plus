# Bookmark Plus

English · [中文](README_zh.md)

Press `Alt+Q` to save the current web page and search by title, URL, tag or category. The popup supports 14 languages and keeps its own library separate from native browser bookmarks.

## Install or upgrade

Unzip the [latest release](https://github.com/shalom-lab/bookmark-plus/releases/latest), enable developer mode at `chrome://extensions/`, then load the unpacked folder containing `manifest.json`.

**Export before upgrading.** In the old Query tab, clear search and tags, open All Bookmarks, select all and download the JSON. Update files in the same directory and reload the extension. Uninstalling or loading from a different folder can disconnect you from the original extension storage. Existing numeric IDs, legacy single-key sync data and v1 chunks are supported.

## Everyday use

- **Save** fills in the current HTTP or HTTPS page. Type a domain or URL, press Enter or comma to add tags and click the current rating to clear it. Use **+** next to the category to create and select one without losing your draft.
- **Settings → Categories** accepts one category per line. Paste a list, cut and paste to reorder, or use `Alt+↑/↓` to move the current line or selection. Pick the default, then click Save or press `Ctrl+Enter`. Blank lines and duplicates are ignored. Removing a category leaves existing bookmarks and their categories intact. Use From bookmarks to restore a category.
- **Search** matches all words across titles, URLs, tags and categories. Title matches come first. Use ↑ ↓ to select a result, Enter to open it and Esc to clear filters. Click a tag on a result to filter. Multiple selected tags match any of them. The menu beside the category tabs lists every category with bookmarks. Hover a row or focus it to edit or delete.
- **Export selected** appears after checking rows. Select all and invert apply to all pages of the filtered results, 40 rows per page. Changing filters clears selection. Deletion requires confirmation.
- **Settings → Backup** exports the entire library independently of filters. Files include bookmark metadata, not preferences or tokens.
- **Import** accepts an array or a single JSON object with a nonempty `title` and valid `url`. Invalid rows are skipped. The last valid occurrence of a URL wins within a file. Confirm updates to matching bookmarks or cancel the entire import. Existing IDs and creation times are retained.

## Storage

Permissions are limited to `storage` and `activeTab`. The extension saves locally first and writes UTF-8 sized chunks to Chrome sync. About 100 KB of sync storage is shared with preferences. If a local-only warning appears, export a backup. A subsequent edit retries sync when available.

New snapshots include an integrity check. Reads prefer the newest complete list. Unsynced local edits are retained if a newer remote snapshot appears. Simultaneous edits on different devices do not merge automatically. Export both copies before reconciling them by import.

## Optional GitHub backup

Open Settings → GitHub. Prefer a private repository and a fine-grained token with Contents read and write access only to that repository. Saving a new repository or token checks repository access and account push permission. Actual token write access and branch rules are enforced when uploading. Directory-only edits are checked locally. An empty path means the root and new relative folders are allowed.

You can also preset these keys in the extension page’s `localStorage`. Startup reads them without network validation. Local credentials are stored in plain text.

| Key | Value |
| --- | --- |
| `gh-bookmark-plus-repo` | `owner/repo` |
| `gh-bookmark-plus-token` | GitHub personal access token |
| `gh-bookmark-plus-path` | Optional directory, default `bookmarks` |

New credentials stay on the device. Older synced settings remain readable. Confirming migration when resaving them removes the old synced settings, so other devices need separate setup. Clearing settings leaves repository files intact. Each manual upload sends the complete library to the default branch after confirming the target and any overwrite. Public repositories expose bookmark data, including in commit history.

## Release automation

Run `npm run package` for a local ZIP. In [Bookmark Plus release](https://github.com/shalom-lab/bookmark-plus/actions/workflows/build.yml), a manual `build` only packages and tests the extension. Pushing a version tag matching both package and manifest versions runs the tests on the unpacked ZIP, publishes a GitHub Release, verifies the published ZIP digest and submits it to the Chrome Web Store.

[Create the first store item and authorize the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api). Set these five **Actions repository secrets** for the publishing account and store item. The OAuth client must match the refresh token with scope `https://www.googleapis.com/auth/chromewebstore`.

- `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`, `CHROME_REFRESH_TOKEN`
- `CHROME_PUBLISHER_ID`, `CHROME_EXTENSION_ID` (the ID in the store dashboard)

The default is to stage on approval. Set the optional repository variable `CWS_MODE` to `off` to disable tag-based submissions or `auto` to publish on approval. For an existing GitHub Release, run the workflow on `main`, choose `chrome-review` and enter the tag, for example `v1.2.3`. This verifies and submits the existing ZIP without rebuilding and always stages on approval.

## Development and checks

Use Node.js 22.12+.

```sh
npm ci
npm test
npm run build
npx playwright-core install chromium
npm run test:extension
npm run benchmark
```

Load `dist/` as an unpacked extension. Set `CHROMIUM_PATH` to use an existing test Chromium executable. Browser tests use a disposable profile and synthetic data. Benchmarks measure duplicate merging and selection inversion only, reporting the median of five runs after warmup.

Use `npm run dev` for a web preview with localStorage, or `npm run dev:extension` to rebuild on changes and reload `dist/` for extension APIs.
