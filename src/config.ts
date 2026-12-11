/**
 * dsh-knowledge-base — 共享配置层（两插件行共读同一份文件）。
 *
 * 为什么需要这一层：
 *   插件有两个行（host 工具行 `knowledge-base` 与 web 端点行 `knowledge-base/web`），
 *   两边都要读同一套切块/检索/存储/模式参数。若各自走 cordis Config，会变成两份
 *   互不同步的值——headless 导入与 Web 导入行为不一致。
 *
 * 分层：
 *   DSH Config（cordis.patch.yml，两行各自声明）  ← 基础层：管理员入口，升级保留
 *          ↓ 首次读取时播撒（config.json 不存在时写入初始快照）
 *   $DSH_HOME/knowledge-base/config.json           ← 用户层：设置面板写，两行共读
 *
 * 读取规则：
 *   1. config.json 存在 → 逐字段以它为准（缺失字段用 baseline / 默认值补）；
 *   2. 不存在 → 用 baseline（来自 Config）合并默认值，并写入 config.json；
 *   3. 文件损坏（非 JSON）→ 回落 baseline，**不覆盖坏文件**（留给人排查）。
 *
 * 本模块只依赖 node:* 内置模块，可直接用 `node --experimental-strip-types` 验证。
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'

/** 使用模式。 */
export type KbMode = 'upload' | 'mirror'

/** 监控目录配置（与 folders.ts 的 RawFolderConfig 对应，此处避免循环依赖只做结构兼容）。 */
export interface KbFolderSetting {
  path: string
  label?: string
  categoryDepth?: number
  recursive?: boolean
  ignore?: string[]
}

/** 同步行为配置（与 folders.ts 的 RawSyncConfig 对应）。 */
export interface KbSyncSetting {
  watch?: boolean
  rescanMinutes?: number
  maxFileMB?: number
  maxFiles?: number
  pythonPath?: string
}

/** 知识库的完整可调配置。 */
export interface KbSettings {
  /**
   * 使用模式：
   *   - `upload`（默认）：用户自行上传与整理，内容可自由编辑，不启动目录扫描。
   *   - `mirror`：严格映射磁盘目录，内容只读，由扫描器自动同步。
   */
  mode: KbMode
  /** 单块最大字符数（超出硬切）。 */
  chunkMax: number
  /** 最小块字符数（小于它的相邻块会被合并）。 */
  minChunk: number
  /** 关键词检索返回条数上限。 */
  searchLimit: number
  /** 列表（listEntries）返回条数上限。 */
  listLimit: number
  /** 未指定分类时的兜底分类名。 */
  defaultCategory: string
  /** 数据库文件绝对路径；空字符串 = 默认 $DSH_HOME/knowledge-base/kb.sqlite。 */
  dbPath: string
  /** 监控目录（仅 mirror 模式生效）。 */
  folders: KbFolderSetting[]
  /** 同步行为（仅 mirror 模式生效）。 */
  sync: KbSyncSetting
}

/** 各字段的取值范围（供校验与 UI 复用）。 */
export const SETTINGS_LIMITS = {
  chunkMax: { min: 200, max: 20_000 },
  minChunk: { min: 0, max: 20_000 },
  searchLimit: { min: 1, max: 500 },
  listLimit: { min: 1, max: 10_000 },
  defaultCategoryMaxLength: 100,
} as const

/** 默认配置。 */
export const SETTINGS_DEFAULTS: KbSettings = {
  mode: 'upload',
  chunkMax: 2000,
  minChunk: 600,
  searchLimit: 50,
  listLimit: 1000,
  defaultCategory: '未分类',
  dbPath: '',
  folders: [],
  sync: {},
}

/** 需要重启才生效的字段（供 UI 生成横幅）。 */
export const RESTART_FIELDS = ['mode', 'folders', 'sync', 'dbPath'] as const

/** 知识库根目录（数据与配置的默认位置）。 */
export function kbHome(): string {
  const home = process.env.DSH_HOME ?? join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.dsh')
  return join(home, 'knowledge-base')
}

/** 共享配置文件路径。 */
export function settingsFilePath(): string {
  return join(kbHome(), 'config.json')
}

/**
 * 把任意原始值规范化为合法配置。
 * 越界值夹取而非报错：配置文件可能被手工编辑，插件不应因此不可用。
 */
export function normalizeSettings(raw: unknown, baseline: Partial<KbSettings> = {}): KbSettings {
  const input = isPlainObject(raw) ? raw : {}
  const base = { ...SETTINGS_DEFAULTS, ...baseline }

  const pickNumber = (value: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
    if (!Number.isFinite(n)) return clampNumber(fallback, min, max)
    return clampNumber(Math.floor(n), min, max)
  }

  const chunkMax = pickNumber(input.chunkMax, base.chunkMax, SETTINGS_LIMITS.chunkMax.min, SETTINGS_LIMITS.chunkMax.max)

  return {
    mode: normalizeMode(input.mode ?? base.mode),
    chunkMax,
    // minChunk 的上限跟随 chunkMax，避免「最小块比最大块还大」这种无意义组合。
    minChunk: pickNumber(input.minChunk, base.minChunk, SETTINGS_LIMITS.minChunk.min, chunkMax),
    searchLimit: pickNumber(input.searchLimit, base.searchLimit, SETTINGS_LIMITS.searchLimit.min, SETTINGS_LIMITS.searchLimit.max),
    listLimit: pickNumber(input.listLimit, base.listLimit, SETTINGS_LIMITS.listLimit.min, SETTINGS_LIMITS.listLimit.max),
    defaultCategory: normalizeCategoryName(input.defaultCategory ?? base.defaultCategory),
    dbPath: normalizeDbPath(input.dbPath ?? base.dbPath),
    folders: normalizeFoldersInput(input.folders ?? base.folders),
    sync: normalizeSyncInput(input.sync ?? base.sync),
  }
}

/** 模式规范化：非法值一律回落 upload（默认模式）。 */
export function normalizeMode(value: unknown): KbMode {
  return value === 'mirror' ? 'mirror' : 'upload'
}

/**
 * 读取当前生效配置。
 *
 * @param baseline 来自 cordis Config 的基础层值（可选）。仅在 config.json 缺失或损坏时生效。
 * @returns 生效配置（已规范化）。
 */
export function getSettings(baseline: Partial<KbSettings> = {}): KbSettings {
  const path = settingsFilePath()
  if (!existsSync(path)) {
    const seeded = normalizeSettings({}, baseline)
    // 播撒初始快照失败不应阻断插件启动（例如目录只读）。
    try {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `${JSON.stringify(seeded, null, 2)}\n`, 'utf8')
    } catch {
      // 忽略：下次仍会按 baseline + 默认值工作。
    }
    return seeded
  }
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    return normalizeSettings(parsed, baseline)
  } catch {
    // 文件损坏：回落到 baseline 且不覆盖原文件，方便用户排查。
    return normalizeSettings({}, baseline)
  }
}

/**
 * 更新配置（合并写入）。
 *
 * @param patch 要修改的字段。
 * @param baseline 基础层值（用于填充未提供的字段）。
 * @returns 保存后的完整生效配置。
 */
export function updateSettings(patch: Partial<KbSettings>, baseline: Partial<KbSettings> = {}): KbSettings {
  const current = getSettings(baseline)
  const next = normalizeSettings({ ...current, ...patch }, baseline)
  const path = settingsFilePath()
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

/**
 * 校验一批配置补丁，返回错误信息列表（空数组表示合法）。
 * 与 normalizeSettings 的区别：这里做严格校验并报错，供 HTTP 端点返回 400 用。
 */
export function validateSettingsPatch(patch: Record<string, unknown>): string[] {
  const errors: string[] = []

  if ('mode' in patch && patch.mode !== 'upload' && patch.mode !== 'mirror') {
    errors.push('mode 必须是 upload 或 mirror')
  }
  const checkInt = (field: string, min: number, max: number): void => {
    if (!(field in patch)) return
    const value = patch[field]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`${field} 必须是数字`)
      return
    }
    if (!Number.isInteger(value)) {
      errors.push(`${field} 必须是整数`)
      return
    }
    if (value < min || value > max) errors.push(`${field} 必须在 ${min}–${max} 之间（当前 ${value}）`)
  }

  checkInt('chunkMax', SETTINGS_LIMITS.chunkMax.min, SETTINGS_LIMITS.chunkMax.max)
  checkInt('searchLimit', SETTINGS_LIMITS.searchLimit.min, SETTINGS_LIMITS.searchLimit.max)
  checkInt('listLimit', SETTINGS_LIMITS.listLimit.min, SETTINGS_LIMITS.listLimit.max)

  if ('minChunk' in patch) {
    const value = patch.minChunk
    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
      errors.push('minChunk 必须是整数')
    } else {
      const upper = typeof patch.chunkMax === 'number' ? patch.chunkMax : SETTINGS_LIMITS.chunkMax.max
      if (value < SETTINGS_LIMITS.minChunk.min || value > upper) {
        errors.push(`minChunk 必须在 ${SETTINGS_LIMITS.minChunk.min}–${upper} 之间（当前 ${value}）`)
      }
    }
  }

  if ('defaultCategory' in patch) {
    const value = patch.defaultCategory
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push('defaultCategory 不能为空')
    } else if (value.trim().length > SETTINGS_LIMITS.defaultCategoryMaxLength) {
      errors.push(`defaultCategory 不能超过 ${SETTINGS_LIMITS.defaultCategoryMaxLength} 个字符`)
    }
  }

  if ('dbPath' in patch) {
    const value = patch.dbPath
    if (typeof value !== 'string') {
      errors.push('dbPath 必须是字符串')
    } else if (value.trim() !== '' && !isAbsolute(value.trim())) {
      errors.push('dbPath 必须是绝对路径，或留空使用默认位置')
    }
  }

  if ('folders' in patch && !Array.isArray(patch.folders)) {
    errors.push('folders 必须是数组')
  }
  if ('sync' in patch && (typeof patch.sync !== 'object' || patch.sync === null || Array.isArray(patch.sync))) {
    errors.push('sync 必须是对象')
  }

  return errors
}

// ── 内部工具 ────────────────────────────────────────────────────────────

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function normalizeCategoryName(value: unknown): string {
  if (typeof value !== 'string') return SETTINGS_DEFAULTS.defaultCategory
  const trimmed = value.trim()
  if (trimmed === '') return SETTINGS_DEFAULTS.defaultCategory
  return trimmed.slice(0, SETTINGS_LIMITS.defaultCategoryMaxLength)
}

function normalizeDbPath(value: unknown): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  // 相对路径没有明确基准目录，容易出错，一律视为「未设置」。
  if (trimmed === '' || !isAbsolute(trimmed)) return ''
  return trimmed
}

function normalizeFoldersInput(value: unknown): KbFolderSetting[] {
  if (!Array.isArray(value)) return []
  const out: KbFolderSetting[] = []
  for (const item of value) {
    if (typeof item === 'string') {
      const path = item.trim()
      if (path !== '') out.push({ path })
      continue
    }
    if (!isPlainObject(item)) continue
    const path = typeof item.path === 'string' ? item.path.trim() : ''
    if (path === '') continue
    const entry: KbFolderSetting = { path }
    if (typeof item.label === 'string' && item.label.trim() !== '') entry.label = item.label.trim()
    if (typeof item.categoryDepth === 'number' && Number.isFinite(item.categoryDepth)) {
      entry.categoryDepth = Math.floor(item.categoryDepth)
    }
    if (typeof item.recursive === 'boolean') entry.recursive = item.recursive
    if (Array.isArray(item.ignore)) {
      entry.ignore = item.ignore.filter((x): x is string => typeof x === 'string')
    }
    out.push(entry)
  }
  return out
}

function normalizeSyncInput(value: unknown): KbSyncSetting {
  if (!isPlainObject(value)) return {}
  const out: KbSyncSetting = {}
  if (typeof value.watch === 'boolean') out.watch = value.watch
  if (typeof value.rescanMinutes === 'number' && Number.isFinite(value.rescanMinutes)) {
    out.rescanMinutes = Math.floor(value.rescanMinutes)
  }
  if (typeof value.maxFileMB === 'number' && Number.isFinite(value.maxFileMB)) {
    out.maxFileMB = Math.floor(value.maxFileMB)
  }
  if (typeof value.maxFiles === 'number' && Number.isFinite(value.maxFiles)) {
    out.maxFiles = Math.floor(value.maxFiles)
  }
  if (typeof value.pythonPath === 'string') out.pythonPath = value.pythonPath
  return out
}
