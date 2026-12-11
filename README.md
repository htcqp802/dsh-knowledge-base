<div align="center">

# 🐳 dsh-knowledge-base

**A general-purpose knowledge base plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH)**

Import documents · organize in folders · full-text search · manage in the Web UI

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.5-brightgreen)](package.json)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![Topic: dsh-plugin](https://img.shields.io/badge/topic-dsh--plugin-8257D0)](https://github.com/topics/dsh-plugin)

**English** · [简体中文](README.zh.md) · [Español](README.es.md) · [日本語](README.ja.md)

</div>

---

**dsh-knowledge-base** turns documents into a searchable knowledge base for DeepSeek Harness agents. Drop in a PDF, Word, or Markdown file — it is parsed, chunked by section, and instantly searchable by your agent with FTS5 (BM25) ranked retrieval. A built-in Web UI lets you manage the knowledge base like a file manager: create/rename/delete folders, move files, and browse content.

## ✨ Features

- 📥 **Import anything** — `md / txt / json / yml / csv / tsv / docx / docm / xlsx / xlsm / doc / xls / pdf`, no size limit; PDF is parsed in-process with [pdfjs-dist](https://github.com/mozilla/pdf.js) (cross-platform, zero system dependencies)
- 📂 **Watch a whole folder** — point the plugin at a directory and it scans, watches, and syncs automatically: new files get indexed, changed files replace their entries, deleted files remove them. No one-by-one importing
- 🔁 **Auto-sync on change** — `fs.watch` (recursive) plus a periodic full rescan as a safety net; per-file `mtime + size` comparison means unchanged files are never re-read
- 🗂 **Folder = category** — subdirectory structure maps to knowledge-base folders (`<root>/工作/周报.docx` → category `工作`); files directly in the root go into a category named after the folder
- 🔪 **Auto-chunking** — documents are split by headings/paragraphs; adjacent small chunks are merged to reduce fragmentation
- 🗃 **Upsert** — re-importing the same file overwrites it; no duplicate accumulation
- 📁 **Folder management** — categories are folders: create / rename / delete (empty) / move files, like an OS file manager
- 🔍 **FTS5 full-text search** — SQLite FTS5 (trigram tokenizer, no Chinese segmentation needed) + BM25 relevance ranking; falls back to LIKE for short queries or anomalies
- 🤖 **Agent-native tools** — `kb_query` / `kb_import` / `kb_list` / `kb_update` / `kb_delete` / `kb_folder_sync` / `kb_folder_status`
- 🖥 **Web management UI** — a "Knowledge Base" tab in the conversation view: drag-and-drop import, directory browsing, sync status with per-file failure reasons, search
- ⚙️ **Configurable categories** — no preset categories by default (fits any domain); create folders at runtime from the UI

## 🚀 Install

```sh
dsh plugin --profile web add dsh-knowledge-base
```

> Dependencies: DeepSeek Harness (`dsh`) provides the `@deepseek-ai/*` runtime; Node ≥ 22.5 (built-in `node:sqlite`).

## 🏃 Quick Start

**Via the Web UI (recommended)**
1. Start dsh Web: `dsh web` (or `dsh --profile web`)
2. Open your browser, create a session, and switch to the **Knowledge Base** tab at the top of the session view
3. Drag and drop files to import → auto-chunked → browse / rename / move in the directory view
4. Ask your agent in chat: *"Use kb_query to search for ISO9001"*

**Via agent tools (headless / any profile)**
```
import:  Use kb_import to import /path/to/manual.pdf, category "Documents", tags ["manual"]
search:  Use kb_query to search for "transformer"
list:    Use kb_list / kb_list category=Documents
update:  Use kb_update to change id=3's category to "Documents"
delete:  Use kb_delete to delete id=3
```

## ⚙️ Configuration

```yaml
# In the profile's cordis.patch.yml or when installing the bundle
# No categories are preset (fits any domain); entries without a category go to "Uncategorized".
# You can also create folders directly in the UI (persisted, no config edit needed).
- id: knowledge-base
  name: 'dsh-knowledge-base'
  config:
    categories:            # configure as needed, e.g.:
      - Documents
      - Manuals

    # Watch whole folders — the plugin scans, watches, and syncs them for you.
    folders:
      - path: D:\MyDocuments      # absolute, or relative to the process cwd
        label: MyDocuments        # optional display name, defaults to the dir name
        categoryDepth: 1          # optional, how many subdir levels become a category
        recursive: true           # optional, recurse into subdirectories
        ignore: ['temp']          # optional, extra ignore entries
    sync:
      watch: true                 # fs.watch real-time listening
      rescanMinutes: 30           # periodic full rescan (0 = off)
      maxFileMB: 50               # per-file size limit
      maxFiles: 5000              # per-scan file count limit
      pythonPath: ''              # Python interpreter; empty = auto-detect
```

### 📂 Folder → category mapping

Given `path: D:\MyDocuments` with `categoryDepth: 1`:

| File on disk | Category |
|---|---|
| `D:\MyDocuments\todo.md` | `MyDocuments` (root files use the folder name) |
| `D:\MyDocuments\work\weekly.docx` | `work` |
| `D:\MyDocuments\work\2024\Q1.xlsx` | `work` (depth 1 takes the first subdir only) |

With `categoryDepth: 2` the third row would become `work/2024`.

**Sync rules**

- New file → parsed, chunked, indexed
- Changed file (`mtime`/`size` differ) → old chunks deleted, new ones written
- Deleted file → its entries are removed
- Unchanged file → not even read (fast incremental scans)
- A file you re-categorized by hand keeps its category on later rescans

### 🔤 Document parsing

| Format | How it is parsed |
|---|---|
| `md / txt / json / yml` | read as UTF-8 text |
| `csv / tsv` | built-in: encoding auto-detect (UTF-8 / GB18030 / Big5) + RFC 4180 |
| `docx / xlsx` | ① Python (`python-docx` / `openpyxl`) ② built-in zip+XML reader ③ `soffice` / `pandoc` |
| `doc / xls` (97-2003) | ① `soffice` ② built-in OLE2 + BIFF8 / Word97 piece table ③ `pandas` + `xlrd` |
| `pdf` | `pdftotext` → built-in `pdfjs-dist` |

No extra npm dependencies: everything except `pdfjs-dist` uses Node built-ins
(`node:zlib`, `node:sqlite`). Python is optional — when it is absent, `docx`/`xlsx`
fall back to the built-in reader (same output structure) and `doc`/`xls` to the
built-in OLE2 parser.

## 🗂 Web API (for the UI and third-party integrations)

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/kb/import` | Upload a file (base64 JSON) → parse, chunk, store |
| GET | `/api/kb/list` | List entries and categories |
| GET | `/api/kb/search?q=` | Full-text search (FTS5 + BM25) |
| POST | `/api/kb/update` | Update an entry's category/tags |
| POST | `/api/kb/rename-category` | Rename a category |
| POST | `/api/kb/create-category` | Create a folder (persisted) |
| POST | `/api/kb/delete-category` | Delete an empty folder |
| POST | `/api/kb/move-file` | Move a file (change category) |
| POST | `/api/kb/rename-file` | Rename a file |
| POST | `/api/kb/delete-file` | Delete an entire file |
| POST | `/api/kb/delete-entry` | Delete a single entry |
| GET | `/api/kb/folders` | Watched-folder sync status (read-only) |
| POST | `/api/kb/folder-rescan` | Trigger a rescan manually |

## 🏗 Architecture

```
dsh-knowledge-base (one npm package, three plugin rows)
├── dsh-knowledge-base          host tools: kb_query / kb_import / kb_list / kb_update / kb_delete
│                               / kb_folder_sync / kb_folder_status + the folder scanner
├── dsh-knowledge-base/web      Web endpoints: /api/kb/* (web composition only; reads state, never scans)
└── (client half)               "Knowledge Base" conversation view tab + directory browser UI
```

The scanner lives **only** in the host tool row (present in every profile) so there is
exactly one writer to the SQLite file; the Web row only reads sync state.

Data storage (default):
```
$DSH_HOME/knowledge-base/kb.sqlite    # entries + FTS5 index + meta (dynamic categories) + kb_file (sync state)
$DSH_HOME/knowledge-base/inbox/       # upload temp dir (cleaned up after import)
```

Tables: `kb(id, category, name, summary, payload, tags, source, updated_at)` + `kb_fts` (FTS5 external-content table) + `meta` (dynamic categories) + `kb_file(source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at)`.

## 🔧 Development

```sh
npm install              # install dev dependencies
npm run prepare:types    # extract official @deepseek-ai types from your local DSH install
npm run build            # type-check + bundle (host half + client bundle)
npm run typecheck        # type-check only
```

### Why `prepare:types` exists

The `@deepseek-ai/*` packages published to npm **ship without `.d.ts` files** (only
`.d.ts.map`), so a plain `npm install` gives you the runtime but no types. The script
`scripts/fetch-official-types.mjs` reads your local DSH install (`app.asar`), extracts the
official package sources, and compiles them into `.d.ts` under `node_modules/@deepseek-ai/`:

```sh
node scripts/fetch-official-types.mjs            # auto-detect app.asar
node scripts/fetch-official-types.mjs --asar=/path/to/app.asar
DSH_ASAR_PATH=/path/to/app.asar node scripts/fetch-official-types.mjs
```

No external monorepo checkout is required — `tsconfig.json` is self-contained and
bundling uses `scripts/build.mjs` (esbuild). The old `scripts/link-official-deps.mjs`
remains available if you *want* to link the official monorepo sources for debugging
(`--dir=/path/to/deepseek-harness` or `DSH_HARNESS_DIR`).

> Local verification uses a workspace-local test home, never your real `~/.dsh`:
> ```sh
> DSH_HOME=$PWD/.dsh-home DSH_TELEMETRY_DISABLED=1 \
>   dsh --profile headless --patch dev-headless.cordis.yml \
>   "Use kb_import to import /tmp/test.md, then kb_query to search for 'keyword'"
> ```

## 🗺 Roadmap

- [x] File import (md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf)
- [x] Watched folders with automatic incremental sync
- [x] Folder management (create/rename/delete/move)
- [x] FTS5 full-text search (BM25 + Chinese trigram)
- [x] Knowledge base management Web UI
- [ ] AI auto-classification (direct `ctx.llm` structured calls on import)
- [ ] Entry detail view/edit
- [ ] OCR (scanned PDFs)
- [ ] Better Chinese tokenization (custom tokenizer instead of trigram)

## 🤝 Contributing

PRs welcome! Please read [AGENTS.md](AGENTS.md) (agent development guide) first. Before submitting:
1. `npm run build` passes
2. The headless tool chain is self-tested
3. No local data is committed (`.dsh-home/`, `.test-workspace/`, etc. — see [.gitignore](.gitignore))

## 📄 License

[MIT](LICENSE) © dsh-knowledge-base contributors

## 🔗 Related

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — Everything is a Plugin
- [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) — curated community plugin list
- [pdfjs-dist](https://github.com/mozilla/pdf.js) — PDF parsing engine
