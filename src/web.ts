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
import { readdir, stat } from 'node:fs/promises'
import { dirname, join, resolve, sep, isAbsolute } from 'node:path'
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
  listFileStates, listProblemFiles, summarizeFileStates, getSyncStatus, type KbFileRow,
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

// webServer 是可选的：没有 Web 载体的组合（如 headless）里这一行也应正常激活，只是不注册端点。
// 因此不把它列进 inject，而是在 apply 里用 ctx.inject(['webServer'], …) 等它就绪后再装配路由。
export const inject = ['tools', 'llm', 'agentDefaultModel']

export function apply(ctx: Context, config: Config): void {
  ctx.inject(['webServer'], (webCtx) => { setupWeb(ctx, webCtx, config) })
}

/** 宿主 `webServer.register` 接受的路由描述（kind / path / handler）。 */
type KbRoute = Parameters<Context['webServer']['register']>[0]

/** 一条路由在某个 webServer 上的注册租约。 */
interface RouteLease {
  /** 路由描述；释放后重挂时复用同一个对象。 */
  route: KbRoute
  /** 宿主返回的撤销器；被更新的租约接管后置空 = 当前不占用宿主路由表。 */
  release?: () => void
}

/**
 * 某个 webServer 上的路由租约栈（path → 由旧到新的租约）。
 *
 * 为什么需要它：宿主热重载 / 原地更新插件时**不保证**「先撤旧实例、再挂新实例」。
 * dsh 0.3.0 的插件原地更新实测出现过新实例先激活、旧实例后释放的顺序，于是同一
 * 路径被注册两次，@deepseek-ai/dsh-host-webserver 直接抛
 * `webserver: duplicate exact route "<path>"`——整行 activation 失败，还会连带把
 * 插件的安装/更新事务一起打断（实测让别的插件停在「已卸载」状态）。
 *
 * 因此这里把注册做成幂等：新租约接管同路径的旧注册，旧租约延迟释放时不再拆掉
 * 新注册；若被接管的那一方先死（宿主最终保留了旧实例），则把这层租约重新挂回去。
 *
 * 表挂在 webServer 服务对象上（而不是模块级变量）：`Symbol.for` 保证模块被重新
 * 求值、甚至新旧两份代码同时存在时，仍命中同一张表。
 */
interface RouteLedger {
  stacks: Map<string, RouteLease[]>
}

const ROUTE_LEDGER = Symbol.for('dsh-knowledge-base: webRoutes')

/** 取出（必要时创建）某个 webServer 上的路由租约栈。 */
function ledgerOf(webServer: object): RouteLedger {
  const holder = webServer as { [ROUTE_LEDGER]?: RouteLedger }
  let ledger = holder[ROUTE_LEDGER]
  if (ledger === undefined) {
    ledger = { stacks: new Map() }
    holder[ROUTE_LEDGER] = ledger
  }
  return ledger
}

/** 宿主 webserver 的重复路由错误（见 dsh-host-webserver：duplicate <kind> route）。 */
function isDuplicateRouteError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('duplicate') && error.message.includes('route')
}

/**
 * 占用一条路由，返回属于本次装配的租约。
 *
 * - 同路径已有旧租约 → 先让它让位（否则宿主判定重复）；
 * - 路径已被**别的插件**占用 → 记一条告警并跳过该端点，绝不让整行插件失效；
 * - 其它注册错误照常抛出（那是本插件自己的 bug，必须暴露）。
 */
function acquireRoute(webCtx: Context, ledger: RouteLedger, route: KbRoute): RouteLease {
  let stack = ledger.stacks.get(route.path)
  if (stack === undefined) {
    stack = []
    ledger.stacks.set(route.path, stack)
  }
  const previous = stack[stack.length - 1]
  if (previous?.release !== undefined) {
    const release = previous.release
    previous.release = undefined
    try {
      release()
    } catch {
      // 宿主可能已经撤掉它（例如整棵树被重建），忽略即可。
    }
  }

  const lease: RouteLease = { route }
  try {
    lease.release = webCtx.webServer.register(route)
  } catch (error) {
    if (!isDuplicateRouteError(error)) throw error
    console.warn(`[knowledge-base/web] 端点 ${route.path} 已被其它插件注册，本插件跳过该端点`)
  }
  stack.push(lease)
  return lease
}

/**
 * 释放一条租约。
 *
 * 关键在「谁才是当前顶层」：旧实例的延迟释放不能拆掉新实例的路由；
 * 反过来，若新实例先被丢弃，则把下面那层（仍存活的旧实例）重新挂回宿主路由表。
 */
function releaseRoute(webCtx: Context, ledger: RouteLedger, lease: RouteLease): void {
  const stack = ledger.stacks.get(lease.route.path)
  if (stack === undefined) return
  const index = stack.indexOf(lease)
  if (index < 0) return

  const wasTop = index === stack.length - 1
  stack.splice(index, 1)

  if (!wasTop) return // 上面还有更新的租约占着路由表，什么都不用做。

  // 自己曾是顶层：先让出宿主路由表。
  if (lease.release !== undefined) {
    const release = lease.release
    lease.release = undefined
    try {
      release()
    } catch {
      // 忽略：撤销失败等于路由已不在，后续按需重挂。
    }
  }

  if (stack.length === 0) {
    ledger.stacks.delete(lease.route.path)
    return
  }

  // 把当前最新的租约重新挂回去（调用方就是仍存活的那个实例）。
  const next = stack[stack.length - 1]
  if (next.release === undefined) {
    try {
      next.release = webCtx.webServer.register(next.route)
    } catch {
      // 路径此刻被第三方占用：保持未注册，等下一次热重载再接管。
    }
  }
}

/** 在 webServer 就绪的子上下文里装配配置、数据库与全部 /api/kb/* 端点。 */
function setupWeb(ctx: Context, webCtx: Context, config: Config): void {
  // 基础层：来自 cordis Config（管理员入口）。用户层 config.json 优先。
  const baseline: Partial<KbSettings> = {
    folders: config.folders as unknown as KbSettings['folders'],
    sync: config.sync as unknown as KbSettings['sync'],
  }
  let settings = getSettings(baseline)

  const db = openKb({ dbPath: settings.dbPath })
  // 路由通过 effect 注册：webServer 撤销或插件卸载时自动移除。
  // 同一路径的注册是幂等的（见 RouteLedger）：热重载不会因重复注册让整行激活失败。
  const ledger = ledgerOf(webCtx.webServer)
  const webServer = {
    register(route: KbRoute): void {
      webCtx.effect(() => {
        const lease = acquireRoute(webCtx, ledger, route)
        return () => { releaseRoute(webCtx, ledger, lease) }
      }, 'dsh-knowledge-base: web route')
    },
  }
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
      const python = await detectPython(syncSpec.pythonPath)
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

  // ── 目录浏览（供「选择监控目录」弹窗使用）────────────────────────────────
  // 本机 GUI 工具，信任级别与 kb_import（读任意路径）一致：仅列目录、不读文件内容。
  // 跟随符号链接 = 关闭（防止误入网络盘/自引用目录）；过滤掉系统噪音目录。
  webServer.register({
    kind: 'exact',
    path: '/api/kb/browse',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        let dir = url.searchParams.get('path') ?? ''
        dir = dir.trim()
        // 空 → 给出各平台起始锚点（Windows 列出盘符，类 Unix 从根开始）。
        if (dir === '') {
          if (process.platform === 'win32') return sendJson(res, 200, await browseRoots())
          dir = '/'
        }
        const target = resolve(dir)
        const info = await safeStat(target)
        if (info === null || !info.isDirectory()) {
          return sendJson(res, 400, { error: `目录不存在或不是目录：${target}` })
        }
        const parent = dirname(target)
        const children: Array<{ name: string; path: string }> = []
        let hasMore = false
        try {
          const dirents = await readdir(target, { withFileTypes: true })
          let count = 0
          for (const d of dirents) {
            if (!d.isDirectory()) continue
            if (BROWSE_SKIP.has(d.name)) continue
            if (count >= BROWSE_LIMIT) { hasMore = true; break }
            children.push({ name: d.name, path: join(target, d.name) })
            count++
          }
        } catch (error) {
          return sendJson(res, 400, { error: `无法读取目录：${error instanceof Error ? error.message : String(error)}` })
        }
        children.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
        // 返回当前路径、父路径（到达锚点则为 null）、子目录列表，供前端逐级导航。
        return sendJson(res, 200, {
          path: target,
          parent: parent === target ? null : parent,
          children,
          hasMore,
        })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  // ── 目录搜索（内置浏览器的「搜索」能力）─────────────────────────────────
  // 在 root 之下做有界广度优先遍历，收集名字包含关键词的子目录。
  // 用节点数 / 深度 / 时间三重上限兜底，避免在超大目录树上卡住事件循环——
  // 本行跑在宿主进程内，长时间同步阻塞会冻结所有 HTTP 响应，绝不允许。
  webServer.register({
    kind: 'exact',
    path: '/api/kb/search-dir',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const keyword = (url.searchParams.get('q') ?? '').trim().toLowerCase()
        let root = (url.searchParams.get('root') ?? '').trim()
        if (keyword === '') return sendJson(res, 200, { matches: [], truncated: false })
        if (root === '') {
          if (process.platform === 'win32') return sendJson(res, 400, { error: '请先选择要搜索的磁盘或目录' })
          root = '/'
        }
        const start = resolve(root)
        const info = await safeStat(start)
        if (info === null || !info.isDirectory()) {
          return sendJson(res, 400, { error: `目录不存在或不是目录：${start}` })
        }
        const deadline = Date.now() + SEARCH_TIME_BUDGET_MS
        const queue: Array<{ dir: string; depth: number }> = [{ dir: start, depth: 0 }]
        const matches: Array<{ name: string; path: string }> = []
        let visited = 0
        let truncated = false
        while (queue.length > 0) {
          const cur = queue.shift()
          if (cur === undefined) break
          // 时间预算到 → 直接收工并标记截断（已收集的结果照常返回）。
          if (Date.now() > deadline) { truncated = true; break }
          if (cur.depth >= SEARCH_MAX_DEPTH) { truncated = true; continue }
          let dirents: import('node:fs').Dirent[]
          try {
            dirents = await readdir(cur.dir, { withFileTypes: true })
          } catch {
            // 无权限 / 竞态删除的目录跳过即可，不影响整体搜索。
            continue
          }
          for (const d of dirents) {
            if (!d.isDirectory()) continue
            if (BROWSE_SKIP.has(d.name)) continue
            visited++
            const childPath = join(cur.dir, d.name)
            if (d.name.toLowerCase().includes(keyword)) {
              matches.push({ name: d.name, path: childPath })
              if (matches.length >= SEARCH_MAX_RESULTS) { truncated = true; break }
            }
            if (visited >= SEARCH_MAX_NODES) { truncated = true; break }
            queue.push({ dir: childPath, depth: cur.depth + 1 })
          }
          if (truncated) break
        }
        matches.sort((a, b) => a.path.localeCompare(b.path, 'zh'))
        return sendJson(res, 200, { matches, truncated })
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  })

  /** 列出 Windows 盘符（非 win32 不会用到）。 */
  const browseRoots = async (): Promise<{ path: null; parent: null; children: Array<{ name: string; path: string }>; hasMore: boolean }> => {
    const children: Array<{ name: string; path: string }> = []
    for (let code = 65; code <= 90; code++) {
      const letter = String.fromCharCode(code)
      const root = `${letter}:\\`
      if (existsSync(root)) children.push({ name: root, path: root })
    }
    return { path: null, parent: null, children, hasMore: false }
  }

  // ── 文件树（映射模式按磁盘目录结构展示）────────────────────────────────
  // 数据来源 kb_file 表：root_label + rel_path 就是磁盘相对路径，无需读盘。
  // 只有成功入库的文件才进树（status=ok），失败/跳过项在「同步状态」区单独展示。
  webServer.register({
    kind: 'exact',
    path: '/api/kb/tree',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      // 带 source → 返回该文件的切块条目（前端点开树里的文件时懒加载，
      // 不受 /api/kb/list 的 listLimit 截断影响）。
      const qSource = new URL(req.url ?? '/', 'http://localhost').searchParams.get('source')
      if (qSource !== null && qSource !== '') {
        const rows = db.prepare(
          'SELECT id, category, name, summary, source, updated_at AS updatedAt, tags FROM kb WHERE source = ? ORDER BY id',
        ).all(qSource) as Array<{ id: number; category: string; name: string; summary: string; source: string; updatedAt: string; tags: string | null }>
        const chunks = rows.map((r) => {
          // tags 列存 JSON 文本（见 kb.ts upsertEntry），解析失败回落空数组。
          let tags: string[] = []
          try {
            const parsed = JSON.parse(r.tags ?? '[]') as unknown
            if (Array.isArray(parsed)) tags = parsed.map(String)
          } catch { /* 脏数据按无标签处理 */ }
          return {
            id: r.id,
            name: r.name,
            summary: r.summary,
            category: r.category,
            source: r.source,
            updatedAt: r.updatedAt,
            tags,
          }
        })
        return sendJson(res, 200, { source: qSource, chunks })
      }
      const states = listFileStates(db)
      // source → 条目数（切块数）与首块摘要，用于树上的计数与悬浮提示。
      // 摘要只取每个 source 的首块（MIN(id)）：一次 JOIN 即得，避免把全表 summary
      // 拉进内存——本端点在同步期间被前端轮询，全量加载会明显拖慢响应。
      const agg = new Map<string, { chunks: number; summary: string; category: string; updatedAt: string }>()
      const rows = db.prepare(
        `SELECT g.source AS source, g.n AS n, g.t AS t, k.summary AS summary, k.category AS category
         FROM (
           SELECT source, COUNT(*) AS n, MAX(updated_at) AS t, MIN(id) AS firstId
           FROM kb GROUP BY source
         ) g
         JOIN kb k ON k.id = g.firstId`,
      ).all() as Array<{ source: string; n: number; t: string; summary: string | null; category: string | null }>
      for (const r of rows) {
        agg.set(r.source, { chunks: r.n, summary: r.summary ?? '', category: r.category ?? '', updatedAt: r.t })
      }
      // 节点树：root（label）→ 逐级目录 → 文件。
      const tree = buildTree(states, agg)
      return sendJson(res, 200, {
        mode: settings.mode,
        folders: folders.map((f) => ({ label: f.label, path: f.path })),
        tree,
      })
    },
  })

  // ── 同步进度（切换模式后的首次加载提示）──────────────────────────────────
  // 扫描器只在 host 行跑，把进度写进共享 meta；这里读出来给 UI 显示 x/y。
  webServer.register({
    kind: 'exact',
    path: '/api/kb/sync-status',
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      const status = getSyncStatus(db)
      sendJson(res, 200, {
        mode: settings.mode,
        running: status?.running ?? false,
        status,
        // 已入库文件数（无进度记录时也能给 UI 一个"有多少内容"的判断）。
        files: (db.prepare("SELECT COUNT(*) AS n FROM kb_file WHERE status = 'ok'").get() as { n: number }).n,
        entries: (db.prepare('SELECT COUNT(*) AS n FROM kb').get() as { n: number }).n,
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
      const pythonReady = await detectPython(syncSpec.pythonPath) !== undefined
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
        python: { available: pythonReady },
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
  webCtx.effect(() => () => { db.close() }, 'dsh-knowledge-base: database')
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

/** stat 的安全版：路径不存在或无权限时返回 null，不抛异常。 */
async function safeStat(path: string): Promise<Awaited<ReturnType<typeof stat>> | null> {
  try {
    return await stat(path)
  } catch {
    return null
  }
}

/** 浏览目录时要跳过的系统/噪音目录（对选监控目录无意义，还可能很慢）。 */
const BROWSE_SKIP = new Set([
  '$RECYCLE.BIN', 'System Volume Information', 'node_modules', '.git',
  '__pycache__', '.DS_Store', '$Recycle.Bin',
])
/** 单层最多列出的子目录数（防止超大目录一次返回过多）。 */
const BROWSE_LIMIT = 1000
/** 目录搜索：最大结果数、最大访问节点数、最大下探深度、时间预算（毫秒）。 */
const SEARCH_MAX_RESULTS = 200
const SEARCH_MAX_NODES = 6000
const SEARCH_MAX_DEPTH = 6
const SEARCH_TIME_BUDGET_MS = 4000

/** 树节点（目录或文件）。 */
export interface TreeNode {
  /** 显示名（目录名或文件名）。 */
  name: string
  /** 相对监控根的路径（以 `/` 分隔，空串=根自身）。用于前端稳定 key。 */
  relPath: string
  /** 节点类型。 */
  type: 'dir' | 'file'
  /** 子节点（目录才有，已排序）。 */
  children?: TreeNode[]
  /** 文件才有：source（label/相对路径），点开内容时按它取条目。 */
  source?: string
  /** 文件才有：切块数。 */
  chunks?: number
  /** 文件才有：首块摘要（悬浮提示）。 */
  summary?: string
  /** 目录才有：其下文件总数（含子目录）。 */
  fileCount?: number
}

/**
 * 由 kb_file 状态行构造目录树。
 *
 * 每个监控根（root_label）成为一个顶层节点，其下按 rel_path 逐级展开目录，
 * 末端挂文件。空目录（本轮没有任何成功文件）不会出现——这是知识库视图，
 * 不是文件管理器，只展示已入库的内容。
 */
function buildTree(
  states: readonly KbFileRow[],
  agg: Map<string, { chunks: number; summary: string }>,
): TreeNode[] {
  /** label → 该根下的目录节点索引（relPath → node）。 */
  const rootMap = new Map<string, Map<string, TreeNode>>()
  /** label → 根节点。 */
  const roots = new Map<string, TreeNode>()

  const ensureDir = (label: string, relPath: string): TreeNode => {
    const root = roots.get(label) ?? { name: label, relPath: '', type: 'dir' as const, children: [], fileCount: 0 }
    roots.set(label, root)
    let index = rootMap.get(label)
    if (index === undefined) {
      index = new Map()
      rootMap.set(label, index)
      index.set('', root)
    }
    const existing = index.get(relPath)
    if (existing !== undefined) return existing
    // 逐级确保父目录存在。
    const parts = relPath.split('/').filter((s) => s !== '')
    const name = parts[parts.length - 1] ?? label
    const parentRel = parts.slice(0, -1).join('/')
    const node: TreeNode = { name, relPath, type: 'dir', children: [], fileCount: 0 }
    const parent = parentRel === '' ? root : ensureDir(label, parentRel)
    parent.children = parent.children ?? []
    parent.children.push(node)
    index.set(relPath, node)
    return node
  }

  for (const state of states) {
    if (state.status !== 'ok') continue
    const label = state.rootLabel
    if (label === '') continue // 手工导入的条目（无根标签）不进目录树。
    const dirRel = state.relPath.includes('/') ? state.relPath.slice(0, state.relPath.lastIndexOf('/')) : ''
    const parent = dirRel === '' ? ensureDir(label, '') : ensureDir(label, dirRel)
    const meta = agg.get(state.source)
    const fileName = state.relPath.split('/').pop() ?? state.source
    parent.children = parent.children ?? []
    parent.children.push({
      name: fileName,
      relPath: state.relPath,
      type: 'file',
      source: state.source,
      chunks: meta?.chunks ?? 0,
      summary: meta?.summary ?? '',
    })
  }

  // 汇总每个目录的文件总数并排序：目录在前、文件在后，各自按名称排。
  const finalize = (node: TreeNode): number => {
    let total = 0
    for (const child of node.children ?? []) {
      total += child.type === 'dir' ? finalize(child) : 1
    }
    node.fileCount = total
    node.children?.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name, 'zh')
    })
    return total
  }
  const result = [...roots.values()]
  for (const root of result) finalize(root)
  result.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return result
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
