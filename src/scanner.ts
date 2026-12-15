/**
 * dsh-knowledge-base — 文件夹知识库扫描器（增量同步 + 实时监听 + 定时兜底）。
 *
 * 设计约束（重要）：
 *   1. **单一主人**：扫描器只在 host 工具插件行实例化一次。Web 端点行只读数据库，
 *      不自己扫描——避免两个插件行并发写同一个 SQLite。
 *   2. **不阻塞启动**：首次全量扫描在后台异步进行，DSH 启动不等它。
 *   3. **增量优先**：按 mtime + size 判断文件是否变化，未变则完全不读文件内容。
 *   4. **删除差集**：每轮扫描结束后，磁盘上已不存在的 source 连同条目一起清理。
 *   5. **单文件失败不影响整批**：错误记入 kb_file（status=error），下次扫描自动重试。
 *
 * 同步时机：
 *   - 插件启动时异步跑一轮；
 *   - fs.watch 监听到变更 → 防抖聚合 → 定向同步变化文件；
 *   - 每 rescanMinutes 分钟全量兜底（Windows 监听缓冲区溢出会丢事件）。
 */

import { watch, type FSWatcher } from 'node:fs'
import { basename } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import {
  type FolderSpec, type SyncSpec, type ScannedFile,
  scanFolders, deriveCategory,
} from './folders.ts'
import {
  replaceFileEntries, upsertFileState, deleteFile, deleteFileState,
  listFileStates, getFileState, getFileCategory, setSyncStatus, type KbFileRow,
} from './kb.ts'
import { parseDocument } from './parse.ts'
import { detectPython } from './office.ts'

/** 防抖窗口（毫秒）：编辑器保存常常在短时间内触发多次事件。 */
const DEBOUNCE_MS = 500
/**
 * 首轮扫描的启动延迟（毫秒）。
 *
 * 核心修复是把外部进程从 spawnSync 改成异步 spawn（见 subproc.ts）——解析期间
 * 事件循环不再被冻结。这里再留一个小延迟，让宿主把当前这一 tick 的装配工作
 * （插件加载、索引初始化）跑完再开始扫描，避免首轮扫描挤在启动阶段里。
 * 取 250ms：足够越过同步启动阶段，又远小于测试与用户可感知的等待窗口。
 */
const STARTUP_DELAY_MS = 250
/** 每处理多少个文件发布一次同步进度（兼顾实时性与 SQLite 写频）。 */
const PROGRESS_EVERY = 5
/** 单文件解析失败后的重试间隔（毫秒）：避免每次扫描都重复解析损坏文件。 */
const ERROR_RETRY_MS = 5 * 60 * 1000

/** 一轮同步的结果统计。 */
export interface SyncSummary {
  /** 本次扫描看到的总文件数。 */
  scanned: number
  /** 新增入库的文件数。 */
  added: number
  /** 内容有变化、已替换的文件数。 */
  updated: number
  /** 未变化、跳过的文件数。 */
  unchanged: number
  /** 主动跳过的文件数（不支持的类型/超限/空文件）。 */
  skipped: number
  /** 解析失败的文件数。 */
  failed: number
  /** 因磁盘上已消失而被清理的文件数。 */
  removed: number
  /** 本轮耗时（毫秒）。 */
  elapsedMs: number
  /** 详细问题列表（限条数，避免返回体过大）。 */
  problems: Array<{ source: string; status: string; message: string }>
}

export interface ScannerOptions {
  db: DatabaseSync
  folders: FolderSpec[]
  sync: SyncSpec
  /** 日志输出（默认走 console）。 */
  logger?: (message: string) => void
}

/**
 * 扫描器：持有配置与数据库句柄，对外暴露 start / stop / syncAll / syncFile。
 */
export class FolderScanner {
  #db: DatabaseSync
  #folders: FolderSpec[]
  #sync: SyncSpec
  #logger: (message: string) => void
  /** 各监控根的 fs.watch 句柄。 */
  #watchers = new Map<string, FSWatcher>()
  /** 防抖定时器（按监控根分别聚合）。 */
  #debounceTimers = new Map<string, ReturnType<typeof setTimeout>>()
  /** 待同步的相对路径集合（按监控根聚合）。 */
  #pendingPaths = new Map<string, Set<string>>()
  /** 定时兜底扫描句柄。 */
  #rescanTimer: ReturnType<typeof setInterval> | undefined
  /** 首轮扫描的启动延迟句柄（dispose 时需清掉，避免停止后才开扫）。 */
  #startupTimer: ReturnType<typeof setTimeout> | undefined
  /** 正在同步时的互斥标记：避免监听与定时扫描并发重入。 */
  #running = false
  /** 是否有待补跑（运行期间又收到同步请求）。 */
  #pendingRun = false
  /** 已停止标记。 */
  #stopped = false
  /** Python 可用性提示（只记一次，避免刷屏）。 */
  #pythonWarned = false

  constructor(options: ScannerOptions) {
    this.#db = options.db
    this.#folders = options.folders
    this.#sync = options.sync
    this.#logger = options.logger ?? ((message) => console.log(`[knowledge-base] ${message}`))
  }

  /** 启动：延后跑首轮扫描 + 注册监听 + 定时兜底。 */
  start(): void {
    if (this.#folders.length === 0) {
      this.#logger('未配置监控目录（config.folders），跳过文件夹同步')
      return
    }
    // 首轮扫描推迟到宿主启动完成之后再跑。
    // 直接在此处开跑会和 DSH 的插件装配、会话/工作区索引抢同一个事件循环，
    // 表现是 GUI 启动后短暂"取不到数据"（会话列表为空）。
    const bootDelay = setTimeout(() => {
      this.#startupTimer = undefined
      void this.syncAll().catch((error) => {
        this.#logger(`首次扫描失败：${errorMessage(error)}`)
      })
    }, STARTUP_DELAY_MS)
    bootDelay.unref?.()
    this.#startupTimer = bootDelay
    if (this.#sync.watch) this.#startWatching()
    if (this.#sync.rescanMinutes > 0) {
      const intervalMs = this.#sync.rescanMinutes * 60 * 1000
      this.#rescanTimer = setInterval(() => {
        void this.syncAll({ reason: '定时兜底' }).catch((error) => {
          this.#logger(`定时扫描失败：${errorMessage(error)}`)
        })
      }, intervalMs)
      // 不让定时器阻止进程退出。
      this.#rescanTimer.unref?.()
    }
  }

  /** 停止：释放监听与定时器。 */
  stop(): void {
    this.#stopped = true
    if (this.#startupTimer !== undefined) {
      clearTimeout(this.#startupTimer)
      this.#startupTimer = undefined
    }
    for (const watcher of this.#watchers.values()) {
      try {
        watcher.close()
      } catch {
        // 已关闭的监听忽略。
      }
    }
    this.#watchers.clear()
    for (const timer of this.#debounceTimers.values()) clearTimeout(timer)
    this.#debounceTimers.clear()
    this.#pendingPaths.clear()
    if (this.#rescanTimer !== undefined) clearInterval(this.#rescanTimer)
    this.#rescanTimer = undefined
  }

  /**
   * 全量同步：扫描所有监控目录，按 mtime/size 增量更新，最后清理已消失的文件。
   */
  async syncAll(options: { reason?: string } = {}): Promise<SyncSummary> {
    if (this.#running) {
      // 已有同步在进行：标记补跑，等当前轮结束后自动再跑一次。
      this.#pendingRun = true
      return emptySummary()
    }
    this.#running = true
    const started = Date.now()
    const summary = emptySummary()
    // 本轮原因文案（供 UI 进度提示区分"启动/定时/手动"）。
    const reason = options.reason ?? '启动扫描'
    const publish = (over: Partial<{ total: number; done: number; finished: boolean }> = {}) => {
      setSyncStatus(this.#db, {
        running: over.finished !== true,
        reason,
        total: over.total ?? lastTotal,
        done: over.done ?? lastDone,
        added: summary.added,
        updated: summary.updated,
        failed: summary.failed,
        startedAt: started,
        finishedAt: over.finished === true ? Date.now() : null,
      })
    }
    let lastTotal = 0
    let lastDone = 0
    // 开跑即发布 running，让刚切到映射模式的前端能立刻显示"正在同步"。
    publish()
    try {
      const result = scanFolders(this.#folders, this.#sync)
      summary.scanned = result.files.length + result.skipped.length
      summary.skipped = result.skipped.length
      lastTotal = result.files.length
      publish({ total: lastTotal, done: 0 })

      // 已有状态：source → { mtime, size, status, updatedAt }
      const previous = new Map(listFileStates(this.#db).map((row) => [row.source, row]))
      const seen = new Set<string>()
      let done = 0

      for (const file of result.files) {
        seen.add(file.source)
        const prev = previous.get(file.source)
        // 未变化且上次成功 → 跳过（连文件都不读）。
        if (prev !== undefined && prev.mtimeMs === file.mtimeMs && prev.size === file.size) {
          if (prev.status === 'ok') {
            summary.unchanged++
            done++
            if (done % PROGRESS_EVERY === 0) publish({ done })
            continue
          }
          // 上次失败：按重试间隔判断是否再试。
          if (prev.status === 'error' && !shouldRetry(prev.updatedAt)) {
            summary.unchanged++
            summary.problems.push({ source: file.source, status: prev.status, message: prev.message ?? '' })
            done++
            if (done % PROGRESS_EVERY === 0) publish({ done })
            continue
          }
        }
        const outcome = await this.#syncOne(file, prev !== undefined)
        if (outcome === 'added') summary.added++
        else if (outcome === 'updated') summary.updated++
        else if (outcome === 'failed') {
          summary.failed++
          const state = this.#readState(file.source)
          summary.problems.push({ source: file.source, status: 'error', message: state?.message ?? '未知错误' })
        }
        done++
        // 每处理 PROGRESS_EVERY 个文件发布一次进度（避免高频小写入）。
        if (done % PROGRESS_EVERY === 0) publish({ done })
      }
      lastDone = done

      // 记录被跳过的条目（不支持的格式/超限），让 UI 能看到原因。
      for (const skip of result.skipped) {
        // 只记录属于监控目录内部的跳过项；用相对路径反推 source。
        const rel = this.#relativize(skip.path)
        if (rel === undefined) continue
        seen.add(rel.source)
        upsertFileState(this.#db, {
          source: rel.source,
          rootLabel: rel.rootLabel,
          relPath: rel.relPath,
          mtimeMs: 0,
          size: 0,
          status: 'skipped',
          message: skip.reason,
          chunks: 0,
        })
      }

      // 删除差集：磁盘上已不存在的文件，清理条目与状态。
      const configuredRoots = new Set(this.#folders.map((f) => f.label))
      for (const [source, state] of previous) {
        // 只清理属于当前配置的监控根的记录（手工导入的文件 source 无 label 前缀，不动）。
        if (!configuredRoots.has(state.rootLabel)) continue
        if (seen.has(source)) continue
        deleteFile(this.#db, source)
        deleteFileState(this.#db, source)
        summary.removed++
      }

      // 遍历错误（目录不可读等）也记录下来，便于排查配置问题。
      for (const error of result.errors) {
        this.#logger(`扫描警告：${error.path} — ${error.reason}`)
      }
      if (result.truncated) {
        this.#logger(`扫描已达上限（${this.#sync.maxFiles} 个文件），部分文件未处理；可调大 config.sync.maxFiles`)
      }

      summary.elapsedMs = Date.now() - started
      this.#logger(
        `${reason}完成：共 ${summary.scanned} 个文件，新增 ${summary.added}，更新 ${summary.updated}，` +
        `未变 ${summary.unchanged}，跳过 ${summary.skipped}，失败 ${summary.failed}，清理 ${summary.removed}` +
        `（${summary.elapsedMs}ms）`,
      )
      return summary
    } finally {
      this.#running = false
      // 无论成功还是抛异常都收尾，把 running 置回 false；done 拉到 total 表示本轮结束。
      publish({ finished: true, done: lastTotal })
      // 运行期间收到过请求 → 补跑一轮。
      if (this.#pendingRun && !this.#stopped) {
        this.#pendingRun = false
        setTimeout(() => {
          void this.syncAll({ reason: '补跑扫描' }).catch(() => undefined)
        }, 50).unref?.()
      }
    }
  }

  /**
   * 定向同步单个文件（监听触发时用）。
   * 文件已不存在 → 删除其条目；存在 → 按需重新解析。
   */
  async syncFile(file: ScannedFile): Promise<'added' | 'updated' | 'failed' | 'unchanged'> {
    const prev = this.#readState(file.source)
    if (prev !== undefined && prev.mtimeMs === file.mtimeMs && prev.size === file.size && prev.status === 'ok') {
      return 'unchanged'
    }
    return this.#syncOne(file, prev !== undefined)
  }

  /** 同步一个文件：解析 → 替换条目 → 写状态。 */
  async #syncOne(file: ScannedFile, existed: boolean): Promise<'added' | 'updated' | 'failed'> {
    try {
      // 保留用户手动归类的分类：已入库的文件沿用现有分类，不被目录结构覆盖。
      const existingCategory = existed ? getFileCategory(this.#db, file.source) : undefined
      const category = existingCategory ?? file.category

      const parsed = await parseDocument(file.absPath, { pythonPath: this.#sync.pythonPath })
      // 条目名去掉 label 前缀，只保留文件名 · 节标题，避免 UI 里名字过长。
      const fileLabel = basename(file.relPath)
      const chunks = parsed.chunks.map((chunk) => ({
        category,
        name: rewriteChunkName(chunk.name, parsed.source, fileLabel),
        summary: chunk.summary,
        payload: chunk.payload,
      }))
      replaceFileEntries(this.#db, file.source, chunks)
      upsertFileState(this.#db, {
        source: file.source,
        rootLabel: file.rootLabel,
        relPath: file.relPath,
        mtimeMs: file.mtimeMs,
        size: file.size,
        status: 'ok',
        message: null,
        chunks: chunks.length,
      })
      return existed ? 'updated' : 'added'
    } catch (error) {
      const message = errorMessage(error)
      upsertFileState(this.#db, {
        source: file.source,
        rootLabel: file.rootLabel,
        relPath: file.relPath,
        mtimeMs: file.mtimeMs,
        size: file.size,
        status: 'error',
        message,
        chunks: 0,
      })
      // Python 缺失只提示一次，避免每个 Office 文件刷一条。
      if (!this.#pythonWarned && /Python|python-docx|openpyxl/.test(message)) {
        this.#pythonWarned = true
        this.#logger(`Office 解析降级：${message}`)
      } else {
        this.#logger(`文件解析失败：${file.relPath} — ${message}`)
      }
      return 'failed'
    }
  }

  /** 读取单文件状态。 */
  #readState(source: string): KbFileRow | undefined {
    // 必须按 source 单行查：listFileStates 是全表扫描，
    // 每个文件都调一次会让一轮扫描退化成 O(n²)。
    return getFileState(this.#db, source)
  }

  /** 把磁盘绝对路径映射回 (source, rootLabel, relPath)。 */
  #relativize(absPath: string): { source: string; rootLabel: string; relPath: string } | undefined {
    const normalized = absPath.replaceAll('\\', '/')
    for (const spec of this.#folders) {
      const root = spec.path.replaceAll('\\', '/')
      if (normalized === root) continue
      if (!normalized.startsWith(`${root}/`)) continue
      const relPath = normalized.slice(root.length + 1)
      return {
        source: `${spec.label}/${relPath}`,
        rootLabel: spec.label,
        relPath,
      }
    }
    return undefined
  }

  /** 注册各监控根的递归监听（Windows 原生支持 recursive）。 */
  #startWatching(): void {
    for (const spec of this.#folders) {
      try {
        const watcher = watch(spec.path, { recursive: spec.recursive }, (_event, filename) => {
          if (filename === null || filename === undefined) return
          this.#enqueue(spec, String(filename))
        })
        watcher.on('error', (error) => {
          this.#logger(`监听目录失败（${spec.path}）：${errorMessage(error)}`)
        })
        this.#watchers.set(spec.path, watcher)
      } catch (error) {
        this.#logger(
          `无法监听目录（${spec.path}）：${errorMessage(error)}。已改用定时扫描兜底（每 ${this.#sync.rescanMinutes} 分钟）`,
        )
      }
    }
  }

  /** 把变更路径加入待处理集合并重置防抖定时器。 */
  #enqueue(spec: FolderSpec, relPath: string): void {
    let set = this.#pendingPaths.get(spec.path)
    if (set === undefined) {
      set = new Set()
      this.#pendingPaths.set(spec.path, set)
    }
    set.add(relPath.replaceAll('\\', '/'))

    const existing = this.#debounceTimers.get(spec.path)
    if (existing !== undefined) clearTimeout(existing)
    const timer = setTimeout(() => {
      this.#debounceTimers.delete(spec.path)
      const paths = this.#pendingPaths.get(spec.path)
      this.#pendingPaths.delete(spec.path)
      if (paths === undefined || paths.size === 0) return
      void this.#flushPending(spec, paths).catch((error) => {
        this.#logger(`增量同步失败：${errorMessage(error)}`)
      })
    }, DEBOUNCE_MS)
    timer.unref?.()
    this.#debounceTimers.set(spec.path, timer)
  }

  /**
   * 处理一批变更路径。
   * 逐个文件重新 stat：存在则同步，不存在则清理——这样"改名/删除"都能正确处理。
   */
  async #flushPending(spec: FolderSpec, relPaths: Set<string>): Promise<void> {
    if (this.#stopped) return
    const { statSync, existsSync } = await import('node:fs')
    for (const relPath of relPaths) {
      // 忽略目录变更事件里常见的大量临时文件。
      const name = relPath.split('/').pop() ?? ''
      if (name.startsWith('~$') || name.endsWith('.tmp') || name.endsWith('.swp')) continue

      const absPath = `${spec.path}${spec.path.endsWith('\\') || spec.path.endsWith('/') ? '' : '/'}${relPath}`
      const source = `${spec.label}/${relPath}`
      if (!existsSync(absPath)) {
        // 文件已删除（或改名）：清理条目与状态。
        deleteFile(this.#db, source)
        deleteFileState(this.#db, source)
        continue
      }
      let stat
      try {
        stat = statSync(absPath)
      } catch {
        continue
      }
      if (!stat.isFile()) continue

      const { extname } = await import('node:path')
      const ext = extname(relPath).toLowerCase()
      const { SUPPORTED_EXTENSIONS } = await import('./folders.ts')
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue
      if (stat.size > this.#sync.maxFileMB * 1024 * 1024) continue

      const file: ScannedFile = {
        absPath,
        source,
        relPath,
        rootLabel: spec.label,
        category: deriveCategory(relPath, spec.label, spec.categoryDepth),
        mtimeMs: Math.floor(stat.mtimeMs),
        size: stat.size,
        ext,
      }
      const outcome = await this.syncFile(file)
      if (outcome !== 'unchanged') {
        this.#logger(`监听同步：${relPath} → ${outcome}`)
      }
    }
  }
}

/** 空统计。 */
function emptySummary(): SyncSummary {
  return {
    scanned: 0, added: 0, updated: 0, unchanged: 0, skipped: 0,
    failed: 0, removed: 0, elapsedMs: 0, problems: [],
  }
}

/** 失败文件是否已过重试间隔。 */
function shouldRetry(updatedAt: string): boolean {
  // updated_at 是 SQLite 的 'YYYY-MM-DD HH:MM:SS'（UTC）。
  const parsed = Date.parse(`${updatedAt.replace(' ', 'T')}Z`)
  if (Number.isNaN(parsed)) return true
  return Date.now() - parsed >= ERROR_RETRY_MS
}

/**
 * 重写切块名：解析器用「文件名 · 节标题」，这里换成监控目录里的实际文件名，
 * 避免把临时解析路径或 label 前缀带进条目名。
 */
function rewriteChunkName(original: string, parsedSource: string, fileLabel: string): string {
  const prefix = `${parsedSource} · `
  if (original.startsWith(prefix)) return `${fileLabel} · ${original.slice(prefix.length)}`
  if (original === parsedSource) return fileLabel
  return original
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 供上层检查 Python 环境（用于工具/端点的诊断信息）。 */
export async function pythonAvailable(pythonPath?: string): Promise<boolean> {
  return await detectPython(pythonPath) !== undefined
}
