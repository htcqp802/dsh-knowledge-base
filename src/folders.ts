/**
 * dsh-knowledge-base — 监控目录的配置归一化、文件遍历与分类推导。
 *
 * 职责边界（不碰数据库、不做解析）：
 *   1. 把 cordis 配置里的 `folders` 归一化成内部结构（缺省值、绝对路径、去重）；
 *   2. 递归遍历目录，产出「待同步文件清单」（含 mtime/size，供增量判断）；
 *   3. 由相对路径推导知识库分类（子目录 = 分类，根文件归入以文件夹名命名的分类）。
 *
 * 分类映射规则（categoryDepth = N）：
 *   <root>/待办.md              → 分类 = label（文件夹名）
 *   <root>/工作/周报.docx       → 分类 = 工作               （depth=1）
 *   <root>/工作/2024/Q1.xlsx    → 分类 = 工作               （depth=1，取前 N 级拼接）
 *   depth=2 时                 → 分类 = 工作/2024
 */

import { readdirSync, statSync, existsSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

/** 单个监控目录（归一化后）。 */
export interface FolderSpec {
  /** 用户配置的原始路径（已 resolve 为绝对路径）。 */
  path: string
  /** 显示名与根级分类名；默认取目录名。 */
  label: string
  /** 子目录取前几级拼成分类（默认 1）。 */
  categoryDepth: number
  /** 是否递归子目录（默认 true）。 */
  recursive: boolean
  /** 忽略的目录名/文件名或 glob（默认见 DEFAULT_IGNORE）。 */
  ignore: string[]
}

/** 同步行为配置（归一化后）。 */
export interface SyncSpec {
  /** 是否启用实时监听（默认 true）。 */
  watch: boolean
  /** 定时全量重扫间隔（分钟，0 = 关闭）。 */
  rescanMinutes: number
  /** 单文件大小上限（MB，超过则跳过）。 */
  maxFileMB: number
  /** 单次扫描文件数上限（防止误配大目录导致卡死）。 */
  maxFiles: number
  /** Python 解释器路径（空 = 自动探测）。 */
  pythonPath: string
}

/** 默认忽略项：版本库、依赖目录、Office 临时文件。 */
const DEFAULT_IGNORE = [
  'node_modules', '.git', '.svn', '.hg', '.obsidian', '.trash',
  '.DS_Store', 'Thumbs.db', '~$', '.tmp', '.bak',
]

/** 支持解析的扩展名（小写，含点）。 */
export const SUPPORTED_EXTENSIONS = new Set([
  '.md', '.markdown', '.txt', '.text', '.json', '.yml', '.yaml',
  '.csv', '.tsv',
  '.docx', '.docm', '.doc',
  '.xlsx', '.xlsm', '.xls',
  '.pdf',
])

/** 遍历得到的一个候选文件。 */
export interface ScannedFile {
  /** 磁盘绝对路径。 */
  absPath: string
  /** 知识库 source 值：`label/相对路径`（统一用 `/` 分隔）。 */
  source: string
  /** 相对监控根目录的路径（`/` 分隔）。 */
  relPath: string
  /** 所属监控目录的 label。 */
  rootLabel: string
  /** 推导出的默认分类。 */
  category: string
  /** 修改时间（毫秒）。 */
  mtimeMs: number
  /** 文件大小（字节）。 */
  size: number
  /** 扩展名（小写，含点）。 */
  ext: string
}

/** 遍历结果。 */
export interface ScanResult {
  files: ScannedFile[]
  /** 因超过 maxFiles 或大小限制被跳过的条目。 */
  skipped: Array<{ path: string; reason: string }>
  /** 遍历中遇到的错误（目录不可读等）。 */
  errors: Array<{ path: string; reason: string }>
  /** 是否因上限截断。 */
  truncated: boolean
}

/** 原始配置形态（与 cordis 配置对应，全部可选）。 */
export interface RawFolderConfig {
  path: string
  label?: string
  categoryDepth?: number
  recursive?: boolean
  ignore?: string[]
}

export interface RawSyncConfig {
  watch?: boolean
  rescanMinutes?: number
  maxFileMB?: number
  maxFiles?: number
  pythonPath?: string
}

/**
 * 归一化目录配置。
 *
 * - 相对路径按 `baseDir` 解析为绝对路径（便于用户在配置里写相对路径）；
 * - label 缺省取目录名，重名时追加序号避免分类冲突；
 * - 不存在的目录不丢弃，保留在结果中由上层报告（用户可以稍后创建目录）。
 */
export function normalizeFolders(
  raw: ReadonlyArray<RawFolderConfig | string> | undefined,
  baseDir: string = process.cwd(),
): FolderSpec[] {
  if (raw === undefined) return []
  const specs: FolderSpec[] = []
  const usedLabels = new Set<string>()
  for (const item of raw) {
    // 允许简写：直接给字符串路径。
    const entry: RawFolderConfig = typeof item === 'string' ? { path: item } : item
    const rawPath = (entry.path ?? '').trim()
    if (rawPath === '') continue
    const absPath = isAbsolute(rawPath) ? resolve(rawPath) : resolve(baseDir, rawPath)
    const baseLabel = (entry.label ?? '').trim() !== '' ? (entry.label as string).trim() : (basename(absPath) || 'root')
    // label 去重：同名目录各自成根时，用「名字 (2)」区分，避免 source 前缀碰撞。
    let label = baseLabel
    let n = 2
    while (usedLabels.has(label.toLowerCase())) {
      label = `${baseLabel} (${n})`
      n++
    }
    usedLabels.add(label.toLowerCase())
    specs.push({
      path: absPath,
      label,
      categoryDepth: clampInt(entry.categoryDepth, 1, 1, 16),
      recursive: entry.recursive !== false,
      ignore: mergeIgnore(entry.ignore),
    })
  }
  return specs
}

/** 归一化同步配置。 */
export function normalizeSync(raw: RawSyncConfig | undefined): SyncSpec {
  return {
    watch: raw?.watch !== false,
    rescanMinutes: clampInt(raw?.rescanMinutes, 30, 0, 24 * 60),
    maxFileMB: clampInt(raw?.maxFileMB, 50, 1, 2048),
    maxFiles: clampInt(raw?.maxFiles, 5000, 1, 200_000),
    pythonPath: (raw?.pythonPath ?? '').trim(),
  }
}

/** 整数夹取（NaN/undefined 用默认值）。 */
function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.floor(value)))
}

/** 合并忽略项（用户配置追加在默认值之后，去重）。 */
function mergeIgnore(userIgnore: readonly string[] | undefined): string[] {
  const set = new Set(DEFAULT_IGNORE)
  for (const entry of userIgnore ?? []) {
    const trimmed = entry.trim()
    if (trimmed !== '') set.add(trimmed)
  }
  return [...set]
}

/**
 * 判断某个名字是否应被忽略。
 * 支持三种写法：完整名字（`node_modules`）、前缀（`~$`，Office 临时文件）、通配（`*.tmp`）。
 */
export function isIgnored(name: string, ignore: readonly string[]): boolean {
  for (const pattern of ignore) {
    if (pattern === '') continue
    if (pattern.includes('*')) {
      // 仅支持简单的前缀/后缀通配，够覆盖常见忽略用法。
      const regex = new RegExp(`^${pattern.split('*').map(escapeRegExp).join('.*')}$`, 'i')
      if (regex.test(name)) return true
      continue
    }
    // 无通配：完全相等或以它开头（覆盖 `~$` 这类前缀规则）。
    if (name.toLowerCase() === pattern.toLowerCase()) return true
    if (pattern.length <= 3 && name.startsWith(pattern)) return true
  }
  return false
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 由相对路径推导知识库分类。
 *
 * @param relPath  相对监控根目录的路径（`/` 或 `\` 分隔均可）
 * @param label    监控目录的显示名（根级文件用）
 * @param depth    取前几级子目录作为分类
 */
export function deriveCategory(relPath: string, label: string, depth: number): string {
  const segments = relPath.split(/[\\/]/).filter((s) => s !== '')
  // 最后一段是文件名，其余是目录层级。
  const dirs = segments.slice(0, -1)
  if (dirs.length === 0) return label
  return dirs.slice(0, Math.max(1, depth)).join('/')
}

/** 单个目录的遍历上下文。 */
interface WalkContext {
  spec: FolderSpec
  maxBytes: number
  maxFiles: number
  result: ScanResult
}

/**
 * 遍历全部监控目录，产出待同步文件清单。
 *
 * 不读取文件内容（只 stat），因此大目录也很快；内容解析由上层按需进行。
 * 任何单个文件的失败都只记入 errors，不中断整批。
 */
export function scanFolders(specs: readonly FolderSpec[], sync: SyncSpec): ScanResult {
  const result: ScanResult = { files: [], skipped: [], errors: [], truncated: false }
  const maxBytes = sync.maxFileMB * 1024 * 1024
  for (const spec of specs) {
    if (!existsSync(spec.path)) {
      result.errors.push({ path: spec.path, reason: '目录不存在或不可访问' })
      continue
    }
    walk(spec, spec.path, maxBytes, sync.maxFiles, result, 0)
    if (result.truncated) break
  }
  return result
}

/** 递归遍历（深度优先；遇到上限立即停止）。 */
function walk(
  spec: FolderSpec,
  dir: string,
  maxBytes: number,
  maxFiles: number,
  result: ScanResult,
  depth: number,
): void {
  if (result.truncated) return
  // 防御过深目录（符号链接成环等）。
  if (depth > 64) {
    result.errors.push({ path: dir, reason: '目录层级过深，已跳过' })
    return
  }
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch (error) {
    result.errors.push({ path: dir, reason: `目录不可读：${errorMessage(error)}` })
    return
  }

  for (const name of entries) {
    if (result.truncated) return
    if (isIgnored(name, spec.ignore)) continue
    const absPath = join(dir, name)
    let stat
    try {
      stat = statSync(absPath)
    } catch (error) {
      result.errors.push({ path: absPath, reason: `无法读取文件信息：${errorMessage(error)}` })
      continue
    }
    if (stat.isDirectory()) {
      if (spec.recursive) walk(spec, absPath, maxBytes, maxFiles, result, depth + 1)
      continue
    }
    if (!stat.isFile()) continue

    const ext = extname(name).toLowerCase()
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      result.skipped.push({ path: absPath, reason: `不支持的文件类型 ${ext || '(无扩展名)'}` })
      continue
    }
    if (stat.size > maxBytes) {
      result.skipped.push({ path: absPath, reason: `文件超过 ${Math.round(maxBytes / 1024 / 1024)}MB 上限` })
      continue
    }
    if (stat.size === 0) {
      result.skipped.push({ path: absPath, reason: '空文件' })
      continue
    }
    if (result.files.length >= maxFiles) {
      result.truncated = true
      result.skipped.push({ path: absPath, reason: `已达单次扫描上限 ${maxFiles} 个文件` })
      return
    }

    const relRaw = relative(spec.path, absPath)
    const relPath = relRaw.split(sep).join('/')
    result.files.push({
      absPath,
      // source 用 label 前缀区分不同监控根目录，避免不同子目录下的同名文件互相覆盖。
      source: `${spec.label}/${relPath}`,
      relPath,
      rootLabel: spec.label,
      category: deriveCategory(relPath, spec.label, spec.categoryDepth),
      mtimeMs: Math.floor(stat.mtimeMs),
      size: stat.size,
      ext,
    })
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
