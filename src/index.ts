/**
 * dsh-knowledge-base — 通用知识库插件（host 半部，工具面）。
 *
 * 工具：
 *   kb_query         关键词检索（可按分类过滤）
 *   kb_import        导入单个本机文件（md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf）→ 切块入库
 *   kb_list          列出条目（可按分类过滤）
 *   kb_update        修改条目分类/标签
 *   kb_delete        删除条目
 *   kb_folder_sync   手动触发监控目录同步（全量或指定目录）
 *   kb_folder_status 查看监控目录与文件同步状态
 *
 * 文件夹知识库（本版本新增）：
 *   配置 config.folders 指定监控目录 → 插件启动时扫描、fs.watch 实时监听、
 *   定时兜底重扫；文件变动自动替换条目，文件删除自动清理。
 *   分类由子目录结构推导（子目录 = 分类，根文件归入以文件夹名命名的分类）。
 *
 * 扫描器只在**本插件行**实例化（这一步在所有 profile 都存在），
 * web 端点行只读数据库状态，不参与扫描——避免两个插件行并发写同一个 SQLite。
 *
 * web 端点见 ./web.ts（另一插件行，仅 web 组合挂载）。
 */

import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  openKb, upsertEntry, updateEntry, deleteEntry, listEntries, searchKb,
  listFileStates, listProblemFiles, summarizeFileStates, type KbSearchArgs,
} from './kb.ts'
import { parseDocument, suggestCategory } from './parse.ts'
import { normalizeFolders, normalizeSync, type RawFolderConfig, type RawSyncConfig } from './folders.ts'
import { FolderScanner, pythonAvailable } from './scanner.ts'
import { detectPython } from './office.ts'
import { getSettings, type KbSettings } from './config.ts'

export const name = 'dsh-knowledge-base'

export interface Config {
  /** 知识库分类体系（单值归档维度），可增删。 */
  categories: string[]
  /** 监控目录：把整个文件夹接进知识库，自动扫描与同步。 */
  folders: RawFolderConfig[]
  /** 同步行为。 */
  sync: RawSyncConfig
}

export const Config: Schema<Config> = Schema.object({
  categories: Schema.array(String).default([]),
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

export const inject = ['tools']

export function apply(ctx: Context, config: Config): (() => void) | void {
  // 基础层来自 cordis Config（管理员入口）；用户层 config.json 优先（见 config.ts）。
  const baseline: Partial<KbSettings> = {
    folders: config.folders as unknown as KbSettings['folders'],
    sync: config.sync as unknown as KbSettings['sync'],
  }
  const settings = getSettings(baseline)
  const db = openKb({ dbPath: settings.dbPath })

  // 目录配置以插件配置所在目录为基准解析相对路径。
  const folders = normalizeFolders(settings.folders as unknown as RawFolderConfig[], process.cwd())
  const syncSpec = normalizeSync(settings.sync as unknown as RawSyncConfig)

  // 只有映射模式才启动扫描器：上传模式的语义是「用户自管内容」，
  // 让它去监听磁盘目录会与「内容可自由编辑」冲突（删了又被扫回来）。
  const scanner = settings.mode === 'mirror'
    ? new FolderScanner({
        db,
        folders,
        sync: syncSpec,
        logger: (message) => console.log(`[knowledge-base] ${message}`),
      })
    : undefined
  scanner?.start()

  ctx.tools.register(defineTool({
    name: 'kb_query',
    description:
      '检索知识库（kb = Knowledge Base，知识库）。按关键词在名称/摘要/内容/标签上匹配，' +
      '可按分类过滤。知识库内容来自 kb_import、监控目录自动扫描，或 Web 界面导入的文档。' +
      '典型用法：回答业务问题前先查知识库是否有相关资料。',
    parameters: {
      query: { type: 'string', required: true, description: '检索关键词' },
      category: {
        type: 'string',
        description: `按分类过滤（可选）：${config.categories.length > 0 ? config.categories.join(' / ') : '未配置分类'}`,
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: KbSearchArgs) {
      const rows = searchKb(db, { ...args, limit: settings.searchLimit })
      if (rows.length === 0) {
        return JSON.stringify({ matched: 0, hint: `知识库中未找到与 "${args.query}" 相关的内容` })
      }
      return JSON.stringify({
        matched: rows.length,
        query: args.query,
        category: args.category ?? 'all',
        rows: rows.map((r) => ({
          id: r.id,
          category: r.category,
          name: r.name,
          summary: r.summary,
          source: r.source,
          updatedAt: r.updatedAt,
          tags: r.tags,
          detail: safeJson(r.payload),
        })),
      })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'kb_import',
    description:
      '导入单个本机文件到知识库（支持 md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf）。' +
      '文件按标题/段落自动切块，每块成为一条可检索条目；同名文件重新导入 = 覆盖更新。' +
      '若整个文件夹都需要入库，请改用 kb_folder_sync（本工具只处理单个文件）。',
    parameters: {
      path: { type: 'string', required: true, description: '本机文件绝对路径' },
      category: {
        type: 'string',
        description: `分类（可选）：${config.categories.length > 0 ? config.categories.join(' / ') : '未配置分类，可留空'}；未指定时自动建议`,
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: '标签列表（可选），如 ["ISO9001","SCB14"]',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: { path: string; category?: string; tags?: string[] }) {
      if (settings.mode === 'mirror') {
        return JSON.stringify({
          error: '映射模式下内容只读，不支持导入',
          hint: '该模式的知识库严格映射磁盘目录：把文件放进已配置的目录即可自动同步，或切换到上传模式后再导入',
          mode: settings.mode,
        })
      }
      const parsed = await parseDocument(args.path, {
        pythonPath: syncSpec.pythonPath,
        chunkMax: settings.chunkMax,
        minChunk: settings.minChunk,
      })
      const suggested = args.category ?? suggestCategory(args.path, parsed.chunks[0]?.payload ?? '', config.categories)
      const category = suggested ?? settings.defaultCategory
      const tags = args.tags ?? []
      const ids: number[] = []
      for (const chunk of parsed.chunks) {
        ids.push(upsertEntry(db, {
          category,
          name: chunk.name,
          summary: chunk.summary,
          payload: chunk.payload,
          tags,
          source: parsed.source,
        }))
      }
      return JSON.stringify({
        imported: parsed.chunks.length,
        source: parsed.source,
        category,
        ids,
        note: '如需调整分类或标签，请用 kb_list 找到条目后通过 kb_update 修改',
      })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'kb_list',
    description: '列出知识库条目（可按分类过滤），返回 id/分类/名称/来源/更新时间。',
    parameters: {
      category: {
        type: 'string',
        description: `按分类过滤（可选）：${config.categories.length > 0 ? config.categories.join(' / ') : '未配置分类'}`,
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: { category?: string }) {
      const rows = listEntries(db, args.category, settings.listLimit)
      return JSON.stringify({
        matched: rows.length,
        category: args.category ?? 'all',
        rows: rows.map((r) => ({
          id: r.id, category: r.category, name: r.name, summary: r.summary,
          source: r.source, updatedAt: r.updatedAt, tags: r.tags,
        })),
      })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'kb_update',
    description: '修改知识库条目的分类与标签（导入后分类不当时使用）。',
    parameters: {
      id: { type: 'number', required: true, description: '条目 id（来自 kb_list / kb_query）' },
      category: { type: 'string', required: true, description: `新分类：${config.categories.join(' / ')}` },
      tags: { type: 'array', items: { type: 'string' }, description: '新标签列表' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: { id: number; category: string; tags?: string[] }) {
      if (settings.mode === 'mirror') {
        return JSON.stringify({
          error: '映射模式下内容只读，不支持修改条目',
          hint: '该模式的分类由磁盘目录结构推导，请调整目录后再同步',
          mode: settings.mode,
        })
      }
      updateEntry(db, args.id, args.category, args.tags)
      return JSON.stringify({ updated: args.id, category: args.category })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'kb_delete',
    description: '删除知识库条目。',
    parameters: {
      id: { type: 'number', required: true, description: '条目 id（来自 kb_list / kb_query）' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: { id: number }) {
      if (settings.mode === 'mirror') {
        return JSON.stringify({
          error: '映射模式下内容只读，不支持删除条目',
          hint: '该模式的知识库严格映射磁盘目录：删除磁盘文件后会自动从知识库移除',
          mode: settings.mode,
        })
      }
      deleteEntry(db, args.id)
      return JSON.stringify({ deleted: args.id })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'kb_folder_sync',
    description:
      '手动触发监控目录同步：重新扫描配置的知识库文件夹，' +
      '新增文件入库、变化的文件替换条目、已删除的文件清理条目。' +
      '平时由插件自动同步（监听 + 定时兜底），本工具用于立即强制执行或排查问题。',
    parameters: {
      folder: {
        type: 'string',
        description: '只同步某个监控目录（按 label 匹配，可选）；不填则同步全部',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: { folder?: string }) {
      if (settings.mode !== 'mirror') {
        return JSON.stringify({
          mode: settings.mode,
          note: '当前为上传模式：内容由你上传与维护，未启用磁盘目录同步',
          hint: '需要让知识库严格跟随某个文件夹时，请在设置里把使用模式切换为「映射模式」（需重启）',
        })
      }
      if (folders.length === 0) {
        return JSON.stringify({
          error: '未配置监控目录',
          hint: '映射模式需要在设置面板的「监控目录」里添加目录，或在 profile 的 cordis.patch.yml 中为 knowledge-base 行添加 config.folders，然后重启 DSH',
        })
      }
      const target = (args.folder ?? '').trim()
      if (target !== '' && !folders.some((f) => f.label === target)) {
        return JSON.stringify({
          error: `未找到监控目录「${target}」`,
          available: folders.map((f) => f.label),
        })
      }
      // 指定目录时临时只扫该目录（通过构造一次性扫描器，避免影响常驻实例的配置）。
      const scoped = target === ''
        ? scanner
        : new FolderScanner({
            db,
            folders: folders.filter((f) => f.label === target),
            sync: syncSpec,
            logger: (message) => console.log(`[knowledge-base] ${message}`),
          })
      if (scoped === undefined) {
        return JSON.stringify({ error: '扫描器未启动（当前非映射模式）', mode: settings.mode })
      }
      try {
        const summary = await scoped.syncAll({ reason: '手动同步' })
        return JSON.stringify({
          folder: target === '' ? 'all' : target,
          scanned: summary.scanned,
          added: summary.added,
          updated: summary.updated,
          unchanged: summary.unchanged,
          removed: summary.removed,
          failed: summary.failed,
          elapsedMs: summary.elapsedMs,
          problems: summary.problems.slice(0, 20),
          note: summary.problems.length > 0
            ? '存在解析失败的文件，可用 kb_folder_status 查看原因'
            : '同步完成',
        })
      } finally {
        // 临时扫描器不持有监听与定时器（start 未调用），直接释放即可。
        if (scoped !== scanner) scoped.stop()
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'kb_folder_status',
    description:
      '查看知识库监控目录的同步状态：每个目录的文件数、条目数、' +
      '解析失败/跳过的文件与原因，以及当前 Python（Office 解析）环境是否可用。',
    parameters: {
      problemsOnly: {
        type: 'boolean',
        description: '只看解析失败/跳过的文件（默认 false）',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args: { problemsOnly?: boolean }) {
      const python = detectPython(syncSpec.pythonPath)
      if (args.problemsOnly === true) {
        return JSON.stringify({
          problems: listProblemFiles(db).map((row) => ({
            source: row.source,
            status: row.status,
            message: row.message,
            updatedAt: row.updatedAt,
          })),
        })
      }
      const states = listFileStates(db)
      return JSON.stringify({
        mode: settings.mode,
        modeNote: settings.mode === 'mirror'
          ? '映射模式：知识库严格映射磁盘目录，内容只读'
          : '上传模式：内容由你上传与维护，未启用磁盘目录同步',
        folders: folders.map((folder) => {
          const scoped = states.filter((row) => row.rootLabel === folder.label)
          return {
            label: folder.label,
            path: folder.path,
            exists: true,
            categoryDepth: folder.categoryDepth,
            recursive: folder.recursive,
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
          pythonAvailable: pythonAvailable(syncSpec.pythonPath),
          pythonPath: python ?? null,
          note: python === undefined
            ? '未检测到 Python：docx/xlsx 会走内置 JS 解析（能力等价），doc/xls 走内置 OLE2 解析'
            : 'Python 可用：docx/xlsx 优先用 python-docx/openpyxl 解析（结构更完整）',
        },
        problems: listProblemFiles(db).map((row) => ({
          source: row.source,
          status: row.status,
          message: row.message,
        })),
      })
    },
  }))

  // cordis dispose 钩子：先停扫描器（释放监听与定时器），再关闭数据库。
  return (): void => {
    scanner?.stop()
    db.close()
  }
}

/** payload 可能是 JSON 或 Markdown：能解析则解析，否则原样返回。 */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}
