/**
 * dsh-knowledge-base — web 端点插件行（仅 web 组合挂载）。
 *
 * 为知识库管理 UI 提供 HTTP 接口：
 *   POST /api/kb/import          上传文件（base64 JSON）→ 解析切块入库 → 返回条目与建议分类
 *   POST /api/kb/update          修改条目分类/标签
 *   GET  /api/kb/list            列出条目与分类（?category=）
 *   GET  /api/kb/search          检索（?q=&category=）
 *   POST /api/kb/rename-category 分类重命名
 *   POST /api/kb/move-file       文件移动（改分类）
 *   POST /api/kb/rename-file     文件重命名
 *   POST /api/kb/create-category 新建目录（持久化自定义分类）
 *   POST /api/kb/delete-category 删除目录（空目录直接删；非空需 force）
 *   GET  /api/kb/folders         监控目录与文件同步状态（只读）
 *   POST /api/kb/folder-rescan   手动触发监控目录同步
 *   GET  /api/kb/settings        读取生效配置 + 默认值 + 健康概览
 *   POST /api/kb/settings        保存配置（含可选数据库路径迁移）
 *   POST /api/kb/maintenance     维护动作（重建 FTS / 健康检查）
 *
 * 使用模式（见 config.ts）：
 *   - upload（默认）：用户自管内容，所有写端点可用。
 *   - mirror：内容严格映射磁盘、只读；所有写端点返回 409。
 *
 * 注意：本行**不实例化扫描器**。扫描/监听只在 host 工具行（./index.ts）进行，
 * 这里只读 kb_file 表来展示状态，避免两个插件行并发写同一个 SQLite。
 *
 * 端点走本地回环即可（本机 GUI 使用）；如需跨机器访问请由部署方加反代鉴权。
 */

import { mkdirSync, writeFileSync, rmSync, existsSync, statSync, copyFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
// Type-only：拉入 webServer 服务对 Context 的合并（ctx.webServer）。
import type {} from '@deepseek-ai/dsh-host-webserver'
import {
  kbRoot, kbPath, openKb, upsertEntry, updateEntry, listEntries, searchKb,
  renameCategory, renameCustomCategory, moveFile, renameFile,
  addCategory, getCustomCategories, deleteFile, deleteEntry,
  deleteCategory, rebuildFts, checkHealth,
  listFileStates, listProblemFiles, summarizeFileStates,
} from './kb.ts'
import { parseDocument, suggestCategory } from './parse.ts'
import { normalizeFolders, normalizeSync, type RawFolderConfig, type RawSyncConfig } from './folders.ts'
import { FolderScanner } from './scanner.ts'
import { detectPython } from './office.ts'
import {
  getSettings, updateSettings, validateSettingsPatch, settingsFilePath,
  SETTINGS_DEFAULTS, SETTINGS_LIMITS, RESTART_FIELDS,
  type KbSettings,
} from './config.ts'

export const name = 'dsh-knowledge-base/web'

export interface Config {
  categories: string[]
  folders: RawFolderConfig[]
  sync: RawSyncConfig
}

export const Config: Schema<Config> = Schema.object({
  categories: Schema.array(String).default([]),
  // 与 host 行保持一致，便于 UI 展示目录列表与手动触发重扫。
  folders: Schema.array(Schema.object({
    path: Schema.string().required(),
    label: Schema.string(),
    categoryDepth: Schema.number(),
    recursive: Schema.boolean(),
    ignore: Schema.array(String),
  })).default([]),
  sync: Schema.object({
    watch: Schema.boolean(),
    rescanMinutes: Schema.number(),
    maxFileMB: Schema.number(),
    maxFiles: Schema.number(),
    pythonPath: Schema.string(),
  }).default({}),
})

export const inject = ['tools', 'webServer', 'llm', 'agentDefaultModel']

export function apply(ctx: Context, config: Config): (() => void) | void {
  // 基础层：来自 cordis Config（管理员入口）。用户层 config.json 优先。
  const baseline: Partial<KbSettings> = {
    folders: config.folders as unknown as KbSettings['folders'],
    sync: config.sync as unknown as KbSettings['sync'],
  }
  let settings = getSettings(baseline)

  const db = openKb({ dbPath: settings.dbPath })
  const { webServer } = ctx
  // 仅用于手动重扫端点：按需构造一次性扫描器（不调用 start，因此不注册监听）。
  const folders = normalizeFolders(settings.folders as unknown as RawFolderConfig[], process.cwd())
  const syncSpec = normalizeSync(settings.sync as unknown as RawSyncConfig)

  /**
   * 模式门控：映射模式拒绝一切写操作。
   *
   * 只放在后端是真正的约束；前端隐藏按钮只是体验优化。
   *
   * @returns true 表示已拒绝并写好响应。
   */
  const rejectIfMirror = (res: ServerResponse): boolean => {
    if (settings.mode !== 'mirror') return false
    sendJson(res, 409, {
      error: '映射模式下内容只读。该模式的知识库严格映射磁盘目录，请直接修改磁盘文件。',
      mode: 'mirror',
    })
    return true
  }

  // ── 上传导入 ────────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/import',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const name = String(body.name ?? '')
        const contentBase64 = String(body.contentBase64 ?? '')
        if (name === '' || contentBase64 === '') {
          return sendJson(res, 400, { error: 'name 与 contentBase64 必填' })
        }
        // 写临时文件 → 统一走 parseDocument（支持 docx/pdf 等格式）
        const inbox = join(kbRoot(), 'inbox')
        mkdirSync(inbox, { recursive: true })
        const tmpPath = join(inbox, sanitize(name))
        writeFileSync(tmpPath, Buffer.from(contentBase64, 'base64'))
        try {
          const parsed = await parseDocument(tmpPath, {
            chunkMax: settings.chunkMax, minChunk: settings.minChunk,
          })
          const suggested = suggestCategory(name, parsed.chunks[0]?.payload ?? '', config.categories)
          const category = typeof body.category === 'string' && body.category !== ''
            ? body.category
            : (suggested ?? settings.defaultCategory)
          const ids: number[] = []
          for (const chunk of parsed.chunks) {
            ids.push(upsertEntry(db, {
              category,
              name: chunk.name,
              summary: chunk.summary,
              payload: chunk.payload,
              tags: [],
              source: parsed.source,
            }))
          }
          return sendJson(res, 200, {
            imported: parsed.chunks.length,
            source: parsed.source,
            ids,
            category,
            suggestedCategory: suggested ?? null,
            categories: allCategories(db, config.categories),
            chunks: parsed.chunks.map((c) => ({ name: c.name, summary: c.summary })),
          })
        } finally {
          rmSync(tmpPath, { force: true })
        }
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 修改分类/标签 ───────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/update',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const id = Number(body.id)
        const category = String(body.category ?? '')
        const tags = Array.isArray(body.tags) ? body.tags.map(String) : []
        if (!Number.isFinite(id) || category === '') return sendJson(res, 400, { error: 'id 与 category 必填' })
        updateEntry(db, id, category, tags)
        return sendJson(res, 200, { updated: id, category, tags })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 列表 ────────────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/list',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const category = url.searchParams.get('category') ?? undefined
      const rows = listEntries(db, category, settings.listLimit)
      sendJson(res, 200, {
        matched: rows.length,
        categories: allCategories(db, config.categories),
        category: category ?? 'all',
        rows: rows.map((r) => ({
          id: r.id, category: r.category, name: r.name, summary: r.summary,
          source: r.source, updatedAt: r.updatedAt, tags: r.tags,
        })),
      })
    },
  })

  // ── 检索 ────────────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/search',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const q = url.searchParams.get('q') ?? ''
      const categoryParam = url.searchParams.get('category')
      if (q === '') return sendJson(res, 400, { error: 'q 必填' })
      const rows = categoryParam === null
        ? searchKb(db, { query: q, limit: settings.searchLimit })
        : searchKb(db, { query: q, category: categoryParam, limit: settings.searchLimit })
      sendJson(res, 200, {
        matched: rows.length,
        rows: rows.map((r) => ({
          id: r.id, category: r.category, name: r.name, summary: r.summary,
          source: r.source, updatedAt: r.updatedAt, tags: r.tags,
          detail: safeJson(r.payload),
        })),
      })
    },
  })

  // ── 分类重命名 ──────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/rename-category',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const oldCategory = String(body.oldCategory ?? '')
        const newCategory = String(body.newCategory ?? '').trim()
        if (oldCategory === '' || newCategory === '') return sendJson(res, 400, { error: 'oldCategory 与 newCategory 必填' })
        if (oldCategory === newCategory) return sendJson(res, 200, { renamed: 0 })
        const changed = renameCategory(db, oldCategory, newCategory)
        renameCustomCategory(db, oldCategory, newCategory)
        return sendJson(res, 200, { renamed: changed, from: oldCategory, to: newCategory })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 新建目录 ────────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/create-category',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const name = String(body.name ?? '').trim()
        if (name === '') return sendJson(res, 400, { error: 'name 必填' })
        const added = addCategory(db, name)
        return sendJson(res, 200, { created: added, name, categories: allCategories(db, config.categories) })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 删除目录（空目录直接删；非空需 force 确认级联）────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/delete-category',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const name = String(body.name ?? '').trim()
        if (name === '') return sendJson(res, 400, { error: 'name 必填' })
        const force = body.force === true
        const result = deleteCategory(db, name, force)
        if (result.status === 'not-found') {
          return sendJson(res, 404, { error: `目录「${name}」不存在` })
        }
        if (result.status === 'needs-confirm') {
          return sendJson(res, 409, {
            error: `目录「${name}」下有 ${result.entries} 个条目，删除后不可恢复`,
            needsConfirm: true,
            name,
            entries: result.entries,
            files: result.files,
            monitoredFiles: result.monitoredFiles,
          })
        }
        return sendJson(res, 200, {
          deleted: name,
          entries: result.entries,
          files: result.files,
          monitoredFiles: result.monitoredFiles,
          categories: allCategories(db, config.categories),
        })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 文件移动（改分类）───────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/move-file',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const source = String(body.source ?? '')
        const category = String(body.category ?? '')
        if (source === '' || category === '') return sendJson(res, 400, { error: 'source 与 category 必填' })
        const changed = moveFile(db, source, category)
        return sendJson(res, 200, { moved: changed, source, category })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 文件重命名 ──────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/rename-file',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const source = String(body.source ?? '')
        const newSource = String(body.newSource ?? '').trim()
        if (source === '' || newSource === '') return sendJson(res, 400, { error: 'source 与 newSource 必填' })
        if (source === newSource) return sendJson(res, 200, { renamed: 0 })
        const changed = renameFile(db, source, newSource)
        return sendJson(res, 200, { renamed: changed, from: source, to: newSource })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 删除文件（该文件所有条目）─────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/delete-file',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const source = String(body.source ?? '')
        if (source === '') return sendJson(res, 400, { error: 'source 必填' })
        const deleted = deleteFile(db, source)
        return sendJson(res, 200, { deleted, source })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 删除单个条目 ────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/delete-entry',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const id = Number(body.id)
        if (!Number.isFinite(id)) return sendJson(res, 400, { error: 'id 必填' })
        deleteEntry(db, id)
        return sendJson(res, 200, { deleted: id })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

    // ── 文件清单（全部文件聚合，供「全部文件」视图）────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/files',
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      const rows = db.prepare(
        'SELECT source, category, COUNT(*) AS n, MAX(updated_at) AS t FROM kb GROUP BY source ORDER BY t DESC',
      ).all() as Array<{ source: string; category: string; n: number; t: string }>
      const files = rows.map((r) => {
        const first = db.prepare('SELECT summary FROM kb WHERE source = ? ORDER BY id LIMIT 1').get(r.source) as { summary: string } | undefined
        return { source: r.source, category: r.category, count: r.n, updatedAt: r.t, summary: first?.summary ?? '' }
      })
      sendJson(res, 200, { files, categories: allCategories(db, config.categories) })
    },
  })

  // ── AI 分类建议（LLM 读内容 → 建议分类/改名/标签；只建议不改动）────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/classify',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (rejectIfMirror(res)) return
      try {
        const body = await readJsonBody(req)
        const sources = Array.isArray(body.sources) ? body.sources.map(String) : undefined
        const targets: Array<{ source: string }> = sources !== undefined
          ? sources.map((source) => ({ source }))
          : db.prepare(
              'SELECT source FROM kb GROUP BY source HAVING category = ? ORDER BY MAX(updated_at) DESC LIMIT 20',
            ).all(settings.defaultCategory) as Array<{ source: string }>
        const llm = ctx.get('llm') as unknown as LlmLike | undefined
        // agentDefaultModel 是 Service 实例，需调用 currentSelection() 取 provider/model。
        const defaultModelSvc = ctx.get('agentDefaultModel') as unknown as { currentSelection?: () => DefaultModelLike } | undefined
        const defaultModel = defaultModelSvc?.currentSelection?.()
        const categories = allCategories(db, config.categories)
        const suggestions: Array<Record<string, unknown>> = []
        for (const target of targets) {
          const content = collectFileContent(db, target.source)
          if (content.length < 20) {
            suggestions.push({ source: target.source, error: '文件无有效文本（可能为扫描版），需 OCR 后才能分析' })
            continue
          }
          try {
            const suggestion = await classifyWithLlm(llm, defaultModel, target.source, content, categories)
            suggestions.push(suggestion)
          } catch (error) {
            suggestions.push({ source: target.source, error: `AI 分析失败：${error instanceof Error ? error.message : String(error)}` })
          }
        }
        return sendJson(res, 200, { suggestions })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 监控目录与同步状态（只读）───────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/folders',
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      const states = listFileStates(db)
      const python = detectPython(syncSpec.pythonPath)
      sendJson(res, 200, {
        folders: folders.map((folder) => {
          const scoped = states.filter((row) => row.rootLabel === folder.label)
          return {
            label: folder.label,
            path: folder.path,
            categoryDepth: folder.categoryDepth,
            files: scoped.length,
            ok: scoped.filter((r) => r.status === 'ok').length,
            error: scoped.filter((r) => r.status === 'error').length,
            skipped: scoped.filter((r) => r.status === 'skipped').length,
            chunks: scoped.reduce((n, r) => n + r.chunks, 0),
          }
        }),
        summary: summarizeFileStates(db),
        sync: {
          watch: syncSpec.watch,
          rescanMinutes: syncSpec.rescanMinutes,
          maxFileMB: syncSpec.maxFileMB,
          maxFiles: syncSpec.maxFiles,
        },
        office: {
          pythonAvailable: python !== undefined,
          pythonPath: python ?? null,
        },
        problems: listProblemFiles(db, 50).map((row) => ({
          source: row.source,
          status: row.status,
          message: row.message,
          updatedAt: row.updatedAt,
        })),
      })
    },
  })

  // ── 手动触发重扫 ────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/folder-rescan',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      try {
        const body = await readJsonBody(req)
        const folder = String(body.folder ?? '').trim()
        if (folders.length === 0) {
          return sendJson(res, 200, {
            scanned: 0, added: 0, updated: 0, removed: 0, failed: 0,
            note: '未配置监控目录：请在 profile 的 cordis.patch.yml 中为 knowledge-base 行添加 config.folders',
          })
        }
        const scopedFolders = folder === '' ? folders : folders.filter((f) => f.label === folder)
        if (scopedFolders.length === 0) {
          return sendJson(res, 400, { error: `未找到监控目录「${folder}」`, available: folders.map((f) => f.label) })
        }
        // 一次性扫描器：不调用 start()，因此不会注册 fs.watch 或定时器。
        const scanner = new FolderScanner({
          db,
          folders: scopedFolders,
          sync: syncSpec,
          logger: (message) => console.log(`[knowledge-base/web] ${message}`),
        })
        try {
          const summary = await scanner.syncAll({ reason: 'Web 手动同步' })
          return sendJson(res, 200, {
            scanned: summary.scanned,
            added: summary.added,
            updated: summary.updated,
            unchanged: summary.unchanged,
            removed: summary.removed,
            failed: summary.failed,
            elapsedMs: summary.elapsedMs,
            problems: summary.problems.slice(0, 20),
          })
        } finally {
          scanner.stop()
        }
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 读取配置 ────────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/settings',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (req.method !== 'GET') return sendSettingsPost(req, res)
      const health = checkHealth(db, kbPath(settings.dbPath))
      sendJson(res, 200, {
        settings,
        defaults: SETTINGS_DEFAULTS,
        limits: SETTINGS_LIMITS,
        restartFields: RESTART_FIELDS,
        settingsFile: settingsFilePath(),
        // 健康概览也带上，省一次请求（设置页顶部要显示条目/文件数）。
        health,
        // 监控目录的实际生效值（可能来自 Config 而非 config.json）。
        folders: folders.map((f) => ({ label: f.label, path: f.path })),
        python: { available: detectPython(syncSpec.pythonPath) !== undefined },
      })
    },
  })

  /**
   * 保存配置。
   *
   * 支持 `migrate: true` 触发数据库路径迁移：先把现有库复制到新位置，再写配置。
   * 迁移后需重启（两行各持一个 DatabaseSync 句柄，热切换会导致两边读写不同库）。
   */
  const sendSettingsPost = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const body = await readJsonBody(req)
      const patch = (typeof body.settings === 'object' && body.settings !== null
        ? body.settings
        : body) as Record<string, unknown>
      delete (patch as Record<string, unknown>).migrate

      const errors = validateSettingsPatch(patch)
      if (errors.length > 0) return sendJson(res, 400, { error: errors.join('；'), errors })

      const previous = settings
      const nextCandidate = { ...previous, ...patch } as KbSettings

      // 需要迁移数据库时，先校验目标再复制，最后才落配置。
      if (body.migrate === true) {
        const targetPath = nextCandidate.dbPath
        if (targetPath === '') {
          // 迁移到默认位置也算合法：把库复制回默认目录。
          const defaultPath = kbPath()
          const migrateError = migrateDatabase(kbPath(previous.dbPath), defaultPath)
          if (migrateError !== null) return sendJson(res, 400, { error: migrateError })
        } else {
          const target = targetPath.endsWith('.sqlite') ? targetPath : join(targetPath, 'kb.sqlite')
          nextCandidate.dbPath = target
          const migrateError = migrateDatabase(kbPath(previous.dbPath), target)
          if (migrateError !== null) return sendJson(res, 400, { error: migrateError })
        }
      }

      settings = updateSettings(patch, baseline)
      const restartRequired = RESTART_FIELDS.some((field) => {
        const before = previous[field as keyof KbSettings]
        const after = settings[field as keyof KbSettings]
        return JSON.stringify(before) !== JSON.stringify(after)
      })
      sendJson(res, 200, {
        settings,
        restartRequired,
        restartFields: restartRequired ? RESTART_FIELDS.filter((field) => {
          const before = previous[field as keyof KbSettings]
          const after = settings[field as keyof KbSettings]
          return JSON.stringify(before) !== JSON.stringify(after)
        }) : [],
      })
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
    }
  }

  // ── 维护动作 ────────────────────────────────────────────────────────────
  webServer.register({
    kind: 'exact',
    path: '/api/kb/maintenance',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      try {
        const body = await readJsonBody(req)
        const action = String(body.action ?? '')
        if (action === 'rebuild-fts') {
          const rows = rebuildFts(db)
          return sendJson(res, 200, { action, rebuilt: rows, health: checkHealth(db, kbPath(settings.dbPath)) })
        }
        if (action === 'health-check') {
          return sendJson(res, 200, { action, health: checkHealth(db, kbPath(settings.dbPath)) })
        }
        return sendJson(res, 400, { error: `未知的维护动作「${action}」，可选：rebuild-fts / health-check` })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // cordis dispose 钩子：插件卸载时关闭数据库句柄。
  return (): void => {
    db.close()
  }
}

/**
 * 迁移数据库文件到目标路径。
 *
 * @returns 出错时的说明；成功返回 null。
 */
function migrateDatabase(from: string, to: string): string | null {
  if (from === to) return '源路径与目标路径相同，无需迁移'
  if (!existsSync(from)) return `当前数据库不存在：${from}`
  if (existsSync(to)) return `目标位置已存在数据库文件，为避免覆盖已拒绝：${to}`
  try {
    mkdirSync(dirname(to), { recursive: true })
    copyFileSync(from, to)
    // WAL / SHM 若存在也一并复制，避免目标库缺失未提交事务。
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${from}${suffix}`)) {
        try {
          copyFileSync(`${from}${suffix}`, `${to}${suffix}`)
        } catch {
          // 附属文件复制失败不阻断主库迁移。
        }
      }
    }
    const size = statSync(to).size
    if (size === 0) return '迁移后的数据库文件为空，已中止（请检查磁盘空间）'
    return null
  } catch (error) {
    return `迁移失败：${error instanceof Error ? error.message : String(error)}`
  }
}

/** 读取并解析 JSON 请求体（不设大小上限；大文件以 base64 上传时注意内存占用）。 */
function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(JSON.parse(raw) as Record<string, unknown>)
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(body)
}

/** 文件名安全化。 */
function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-').trim()
}

/** payload 可能是 JSON 或 Markdown。 */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** 合并后的全量分类：配置默认值 ∪ 手动新建的空目录 ∪ 条目实际出现的分类。 */
function allCategories(db: import('node:sqlite').DatabaseSync, configCategories: readonly string[]): string[] {
  const set = new Set(configCategories)
  for (const c of getCustomCategories(db)) set.add(c)
  const rows = db.prepare('SELECT DISTINCT category FROM kb').all() as Array<{ category: string }>
  for (const row of rows) set.add(row.category)
  return [...set]
}

/** 收集某文件的可读内容（前若干条切块的 payload，截断）。 */
function collectFileContent(db: import('node:sqlite').DatabaseSync, source: string): string {
  const rows = db.prepare('SELECT payload FROM kb WHERE source = ? ORDER BY id LIMIT 5').all(source) as Array<{ payload: string }>
  return rows.map((r) => r.payload).join('\n').slice(0, 3000)
}

/** LLM 最小调用面（避免引入完整类型依赖）。 */
interface LlmLike {
  prepareCall(config: { provider: string; model: string; maxTokens?: number }): Promise<{
    /** 解析后的完整 call config（含 adapter 默认值）；stream 必须与它完全一致。 */
    config: Record<string, unknown>
    stream(options: {
      provider?: string
      model?: string
      temperature?: number
      maxTokens?: number
      stop?: string[]
      reasoningEffort?: unknown
      system?: string
      messages: Array<{ role: string; content: Array<{ type: string; text: string }> }>
    }): AsyncIterable<{ type: string; text?: string }>
  }>
}

interface DefaultModelLike {
  provider: string
  model: string
}

/** 调用 LLM 对单个文件生成分类/改名/标签建议（JSON）。 */
async function classifyWithLlm(
  llm: LlmLike | undefined,
  defaultModel: DefaultModelLike | undefined,
  source: string,
  content: string,
  categories: readonly string[],
): Promise<{ source: string; category: string; name: string; tags: string[] }> {
  if (llm === undefined || defaultModel === undefined) throw new Error('LLM 服务不可用')
  const { provider, model } = defaultModel
  const prepared = await llm.prepareCall({ provider, model, maxTokens: 500 })
  const system = '你是文档分类助手。分析文档内容，只输出一个 JSON 对象（不要其他文字）：{"category": 分类名, "name": 规范的文件名(不带扩展名,中文), "tags": [1-3个简短标签]}。分类优先从可用分类中选；都不合适可以提一个新分类名。'
  const prompt = `文档标题：${source}\n可用分类：${categories.join(' / ')}\n文档内容（节选）：\n${content}`
  let text = ''
  // stream 的 config 必须与 prepared.config（含 adapter 默认值）完全一致，否则 INVALID_PREPARED_CALL。
  for await (const chunk of prepared.stream({
    ...prepared.config,
    system,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
  })) {
    if (chunk.type === 'text-delta' && chunk.text !== undefined) text += chunk.text
  }
  const jsonText = /\{[\s\S]*\}/.exec(text)?.[0] ?? text
  const parsed = JSON.parse(jsonText) as { category?: unknown; name?: unknown; tags?: unknown }
  return {
    source,
    category: typeof parsed.category === 'string' ? parsed.category : '',
    name: typeof parsed.name === 'string' ? parsed.name : '',
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : [],
  }
}
