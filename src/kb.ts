/**
 * dsh-knowledge-base — SQLite 知识库核心（通用）。
 *
 * 数据文件：默认 $DSH_HOME/knowledge-base/kb.sqlite，可由配置的 dbPath 覆盖。
 *
 * 表结构：
 *   kb(id, category, name, summary, payload, tags, source, updated_at)
 *   - category  单值归档维度（类别由插件配置，可增删）
 *   - tags      多值细粒度标签（JSON 数组）
 *   - source    来源文件（同名重新导入 = 覆盖更新，upsert 语义）
 *   - updated_at 更新时间戳
 *
 *   kb_file(source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at)
 *   - 文件级同步状态：记录每个被扫描文件的 mtime/size，用于增量判断与失败留存。
 *   - source 与 kb.source 一致；删除文件时两表同步清理。
 *
 * 本模块无任何行业绑定数据；示例/行业数据由上层导入。
 */

import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { mkdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { SETTINGS_DEFAULTS, type KbSettings } from './config.ts'

/** 打开数据库时的运行参数（来自共享配置）。 */
export interface KbRuntimeOptions {
  /** 数据库文件绝对路径；空/未提供则用默认位置。 */
  dbPath?: string
  /** 列表条数上限。 */
  listLimit?: number
  /** 检索条数上限。 */
  searchLimit?: number
}

export interface KbSearchArgs {
  query: string
  category?: string
  /** 检索结果条数上限（覆盖打开时的默认值）。 */
  limit?: number
}

export interface KbRow {
  id: number
  category: string
  name: string
  summary: string
  payload: string
  tags: string[]
  source: string | null
  updatedAt: string
}

/** 文件同步状态（kb_file 表的一行）。 */
export interface KbFileRow {
  source: string
  rootLabel: string
  relPath: string
  mtimeMs: number
  size: number
  /** ok = 已入库；skipped = 主动跳过；error = 解析失败。 */
  status: 'ok' | 'skipped' | 'error'
  message: string | null
  chunks: number
  updatedAt: string
}

export interface KbEntryInput {
  category: string
  name: string
  summary: string
  payload: string
  tags?: string[]
  source?: string
}

/** 知识库根目录（配置、inbox 临时目录、默认数据库所在）。 */
export function kbRoot(): string {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'knowledge-base')
}

/**
 * 知识库数据文件绝对路径。
 *
 * @param override 配置里的 dbPath；空则用默认位置。
 */
export function kbPath(override?: string): string {
  if (override !== undefined && override !== '') return override
  return join(kbRoot(), 'kb.sqlite')
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kb (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  category   TEXT    NOT NULL DEFAULT '未分类',
  name       TEXT    NOT NULL,
  summary    TEXT    NOT NULL DEFAULT '',
  payload    TEXT    NOT NULL,
  tags       TEXT    NOT NULL DEFAULT '[]',
  source     TEXT,
  updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_kb_source_name ON kb(source, name);
CREATE INDEX IF NOT EXISTS idx_kb_category ON kb(category);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 文件同步状态：记录每个被监控文件的 mtime/size 与解析结果，
-- 用于增量判断（未变化则跳过）、失败留存（下次重试）与 UI 状态展示。
CREATE TABLE IF NOT EXISTS kb_file (
  source     TEXT PRIMARY KEY,
  root_label TEXT NOT NULL DEFAULT '',
  rel_path   TEXT NOT NULL DEFAULT '',
  mtime_ms   INTEGER NOT NULL DEFAULT 0,
  size       INTEGER NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'ok',
  message    TEXT,
  chunks     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_kb_file_root ON kb_file(root_label);

-- FTS5 全文检索（trigram tokenizer：中文按 3 字滑窗子串匹配，无需分词器）。
-- 外部内容表 + 程序手动同步（见 ftsInsert / ftsDelete / syncFts）。
CREATE VIRTUAL TABLE IF NOT EXISTS kb_fts USING fts5(
  name, summary, payload, tags,
  content='kb', content_rowid='id', tokenize='trigram'
);
`

/**
 * 打开（必要时创建）知识库，并保证 FTS 索引与数据一致。
 *
 * @param options 来自共享配置的运行参数（dbPath 等）。
 */
export function openKb(options: KbRuntimeOptions = {}): DatabaseSync {
  const path = kbPath(options.dbPath)
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  // WAL：允许读写并发（扫描线程写 + Web 读取互不阻塞）。
  // busy_timeout：拿到锁冲突时等待而不是立刻抛 SQLITE_BUSY。
  try {
    db.exec('PRAGMA journal_mode = WAL')
    db.exec('PRAGMA busy_timeout = 5000')
    db.exec('PRAGMA synchronous = NORMAL')
  } catch {
    // 旧文件系统或只读介质不支持 WAL 时退回默认模式，不影响功能。
  }
  db.exec(SCHEMA)
  syncFts(db)
  return db
}

// ── FTS5 同步 ──────────────────────────────────────────────────────────────

/** 写一行 FTS 索引（外部内容表：按 rowid 对应 kb.id）。 */
function ftsInsert(db: DatabaseSync, id: number, name: string, summary: string, payload: string, tags: string): void {
  db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)')
    .run(id, name, summary, payload, tags)
}

/** 删除一行 FTS 索引。对不存在的 rowid 必须先跳过——外部内容表对不存在行执行 'delete' 会损坏整个索引（SQLite FTS5 已知坑）。 */
function ftsDelete(db: DatabaseSync, id: number): void {
  const row = db.prepare('SELECT rowid FROM kb_fts WHERE rowid = ?').get(id) as { rowid: number } | undefined
  if (row === undefined) return
  db.prepare("INSERT INTO kb_fts(kb_fts, rowid, name, summary, payload, tags) VALUES ('delete', ?, '', '', '', '')")
    .run(id)
}

/** 索引与数据行数不一致时全量重建（首次升级/异常恢复）。 */
function syncFts(db: DatabaseSync): void {
  const dataCount = (db.prepare('SELECT COUNT(*) AS n FROM kb').get() as { n: number }).n
  const ftsCount = (db.prepare('SELECT COUNT(*) AS n FROM kb_fts').get() as { n: number }).n
  if (dataCount === ftsCount) return
  db.exec("INSERT INTO kb_fts(kb_fts) VALUES ('delete-all')")
  const rows = db.prepare('SELECT id, name, summary, payload, tags FROM kb').all() as Array<{
    id: number; name: string; summary: string; payload: string; tags: string
  }>
  const insert = db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)')
  for (const row of rows) {
    insert.run(row.id, row.name, row.summary, row.payload, row.tags)
  }
}

function rowToKbRow(row: Record<string, unknown>): KbRow {
  return {
    id: row.id as number,
    category: row.category as string,
    name: row.name as string,
    summary: row.summary as string,
    payload: row.payload as string,
    tags: JSON.parse((row.tags as string) || '[]') as string[],
    source: (row.source as string | null) ?? null,
    updatedAt: row.updated_at as string,
  }
}

/**
 * 写入一条知识条目（同名同来源 = 覆盖更新）。
 * @returns 条目 id。
 */
export function upsertEntry(db: DatabaseSync, input: KbEntryInput): number {
  const tags = JSON.stringify(input.tags ?? [])
  const payload = typeof input.payload === 'string' ? input.payload : JSON.stringify(input.payload)
  if (input.source !== undefined) {
    // 显式分支（不能用 ON CONFLICT + 无脑 delete/insert）：
    // 全新库第一次插入时 FTS 索引为空，对不存在的 rowid 执行 'delete' 会把外部内容表损坏为 malformed。
    const existing = db.prepare('SELECT id FROM kb WHERE source = ? AND name = ?').get(input.source, input.name) as { id: number } | undefined
    if (existing !== undefined) {
      db.prepare(`
        UPDATE kb SET category = ?, summary = ?, payload = ?, tags = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(input.category, input.summary, payload, tags, existing.id)
      ftsDelete(db, existing.id)
      ftsInsert(db, existing.id, input.name, input.summary, payload, tags)
      return existing.id
    }
    const result = db.prepare(`
      INSERT INTO kb (category, name, summary, payload, tags, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(input.category, input.name, input.summary, payload, tags, input.source)
    const id = Number(result.lastInsertRowid)
    ftsInsert(db, id, input.name, input.summary, payload, tags)
    return id
  }
  const result = db.prepare(`
    INSERT INTO kb (category, name, summary, payload, tags, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
  `).run(input.category, input.name, input.summary, payload, tags)
  const id = Number(result.lastInsertRowid)
  ftsInsert(db, id, input.name, input.summary, payload, tags)
  return id
}

/** 更新条目的分类与标签（同步 FTS：tags 变化）。 */
export function updateEntry(db: DatabaseSync, id: number, category: string, tags?: string[]): void {
  db.prepare('UPDATE kb SET category = ?, tags = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(category, JSON.stringify(tags ?? []), id)
  const row = db.prepare('SELECT name, summary, payload FROM kb WHERE id = ?').get(id) as { name: string; summary: string; payload: string } | undefined
  if (row !== undefined) {
    ftsDelete(db, id)
    ftsInsert(db, id, row.name, row.summary, row.payload, JSON.stringify(tags ?? []))
  }
}

/**
 * 列出条目（可按 category 过滤，按更新时间倒序）。
 *
 * @param limit 返回条数上限（默认取 SETTINGS_DEFAULTS.listLimit）。
 */
export function listEntries(db: DatabaseSync, category?: string, limit: number = SETTINGS_DEFAULTS.listLimit): KbRow[] {
  const where = category !== undefined && category !== '' ? 'WHERE category = ?' : ''
  const params: Array<string | number> = []
  if (category !== undefined && category !== '') params.push(category)
  params.push(limit)
  const rows = db.prepare(`
    SELECT id, category, name, summary, payload, tags, source, updated_at
    FROM kb ${where}
    ORDER BY updated_at DESC, id DESC
    LIMIT ?
  `).all(...params) as Record<string, unknown>[]
  return rows.map(rowToKbRow)
}

// ── 检索 ────────────────────────────────────────────────────────────────

/** 词段切分符：空白与中英文标点（trigram 里空格是普通字符，必须先切开）。 */
const SEGMENT_SPLITTER = /[\s，,、。.;；:：!！?？|｜/＼()（）[\]【】《》<>「」『』"“”‘’]+/

/** 把查询串按空白与标点切成词段（去重、保留原顺序）。 */
function splitSegments(q: string): string[] {
  const out: string[] = []
  for (const part of q.split(SEGMENT_SPLITTER)) {
    if (part !== '' && !out.includes(part)) out.push(part)
  }
  return out
}

/** 构造 FTS5 phrase 字面量（转义内部双引号）。 */
function ftsPhrase(s: string): string {
  return `"${s.replaceAll('"', '""')}"`
}

/** 构造 LIKE 模式并转义 % 与 _，避免通配符误召回。 */
function likePattern(s: string): string {
  return `%${s.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
}

/** LIKE 兜底要搜的四列（与 FTS5 索引列一致，不含 category）。 */
const LIKE_COLUMNS = ['name', 'summary', 'payload', 'tags'] as const

/** 单词段的 LIKE 条件（四列任一命中）。 */
function likeClause(s: string): { sql: string; params: string[] } {
  const pattern = likePattern(s)
  return {
    sql: `(${LIKE_COLUMNS.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`,
    params: LIKE_COLUMNS.map(() => pattern),
  }
}

/** 查询必须选出的列（与 rowToKbRow 对应）。 */
const KB_COLUMNS = 'kb.id, kb.category, kb.name, kb.summary, kb.payload, kb.tags, kb.source, kb.updated_at'

/** 词段是否能在库中命中（用于剔除无命中词段；按 category 范围探测）。 */
function segmentHasHit(db: DatabaseSync, s: string, category?: string): boolean {
  const short = s.length < 3
  try {
    if (!short) {
      const rows = category !== undefined
        ? db.prepare(`
            SELECT kb.id FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
            WHERE kb.category = ? AND kb_fts MATCH ? LIMIT 1`).get(category, ftsPhrase(s))
        : db.prepare(`
            SELECT kb.id FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
            WHERE kb_fts MATCH ? LIMIT 1`).get(ftsPhrase(s))
      return rows !== undefined
    }
    const clause = likeClause(s)
    const rows = category !== undefined
      ? db.prepare(`SELECT id FROM kb WHERE category = ? AND ${clause.sql} LIMIT 1`).get(category, ...clause.params)
      : db.prepare(`SELECT id FROM kb WHERE ${clause.sql} LIMIT 1`).get(...clause.params)
    return rows !== undefined
  } catch {
    return false
  }
}

/**
 * 查询一组词段。
 *
 * @param mode 'AND' = 全部词段都要命中；'OR' = 任一命中即可。
 */
function querySegments(
  db: DatabaseSync,
  segments: string[],
  mode: 'AND' | 'OR',
  category: string | undefined,
  limit: number,
): KbRow[] {
  const long = segments.filter((s) => s.length >= 3)
  const short = segments.filter((s) => s.length < 3)
  if (long.length === 0 && short.length === 0) return []

  const joinMark = mode === 'AND' ? ' AND ' : ' OR '

  // 有长词段且全是长词段（或 mode=AND 时允许混短段）：FTS5 路径，按 BM25 排序。
  if (long.length > 0 && (mode === 'AND' || short.length === 0)) {
    try {
      const match = long.map(ftsPhrase).join(joinMark)
      const wheres: string[] = ['kb_fts MATCH ?']
      const params: Array<string | number> = [match]
      if (category !== undefined) {
        wheres.push('kb.category = ?')
        params.push(category)
      }
      if (mode === 'AND') {
        for (const s of short) {
          const clause = likeClause(s)
          wheres.push(clause.sql)
          params.push(...clause.params)
        }
      }
      params.push(limit)
      const rows = db.prepare(`
        SELECT ${KB_COLUMNS}
        FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
        WHERE ${wheres.join(' AND ')}
        ORDER BY bm25(kb_fts)
        LIMIT ?
      `).all(...params) as Record<string, unknown>[]
      if (rows.length > 0) return rows.map(rowToKbRow)
      if (mode === 'AND') return []
    } catch {
      // FTS 异常（如 trigram 不支持）→ 继续走 LIKE 回退。
    }
  }

  // LIKE 路径（短词段、OR 混短段、FTS 异常）。
  if (mode === 'AND') {
    const wheres: string[] = []
    const params: Array<string | number> = []
    if (category !== undefined) {
      wheres.push('category = ?')
      params.push(category)
    }
    for (const s of segments) {
      const clause = likeClause(s)
      wheres.push(clause.sql)
      params.push(...clause.params)
    }
    params.push(limit)
    const rows = db.prepare(`
      SELECT id, category, name, summary, payload, tags, source, updated_at
      FROM kb
      WHERE ${wheres.join(' AND ')}
      ORDER BY updated_at DESC, id DESC
      LIMIT ?
    `).all(...params) as Record<string, unknown>[]
    return rows.map(rowToKbRow)
  }

  // OR 路径（可能混合长/短词段）。
  const ors: string[] = []
  const params: Array<string | number> = []
  if (long.length > 0) {
    ors.push('(kb.id IN (SELECT rowid FROM kb_fts WHERE kb_fts MATCH ?))')
    params.push(long.map(ftsPhrase).join(' OR '))
  }
  for (const s of short) {
    const clause = likeClause(s)
    ors.push(clause.sql)
    params.push(...clause.params)
  }
  const wheres = [`(${ors.join(' OR ')})`]
  if (category !== undefined) {
    wheres.push('kb.category = ?')
    params.push(category)
  }
  params.push(limit)
  let rows: Record<string, unknown>[]
  try {
    rows = db.prepare(`
      SELECT ${KB_COLUMNS}
      FROM kb
      WHERE ${wheres.join(' AND ')}
      ORDER BY kb.updated_at DESC, kb.id DESC
      LIMIT ?
    `).all(...params) as Record<string, unknown>[]
  } catch {
    // FTS 子查询异常 → 纯 LIKE 兜底。
    if (long.length === 0) return []
    const likeSegs = [...long, ...short]
    const ors2 = likeSegs.map((s) => likeClause(s))
    const w2 = ors2.map((c) => c.sql).join(' OR ')
    const p2: Array<string | number> = ors2.flatMap((c) => c.params)
    const where2 = category !== undefined ? `category = ? AND (${w2})` : `(${w2})`
    if (category !== undefined) p2.unshift(category)
    p2.push(limit)
    rows = db.prepare(`
      SELECT id, category, name, summary, payload, tags, source, updated_at
      FROM kb WHERE ${where2}
      ORDER BY updated_at DESC, id DESC LIMIT ?
    `).all(...p2) as Record<string, unknown>[]
  }
  return rows.map(rowToKbRow)
}

/**
 * 关键词检索：先整串短语精确命中，再拆词 AND 补足；AND 无结果时逐级放宽
 * （剔除库内无命中的词段 → 退 OR）。FTS5 使用 trigram 分词器，词段不足
 * 3 字符或 FTS 异常时回退 LIKE 子串匹配。可按 category 过滤。
 */
export function searchKb(db: DatabaseSync, args: KbSearchArgs): KbRow[] {
  const q = args.query.trim()
  if (q === '') return []
  const category = args.category !== undefined && args.category !== '' ? args.category : undefined
  const limit = args.limit ?? SETTINGS_DEFAULTS.searchLimit

  // 合并结果：先到先得，按 id 去重。
  const seen = new Set<number>()
  const out: KbRow[] = []
  const merge = (rows: KbRow[]): void => {
    for (const row of rows) {
      if (out.length >= limit) return
      if (seen.has(row.id)) continue
      seen.add(row.id)
      out.push(row)
    }
  }

  const segments = splitSegments(q)

  // ① 整串短语精确命中（最高优先；trigram 需要至少 3 个字符）。
  if (q.length >= 3) {
    try {
      const match = ftsPhrase(q)
      const sql = category !== undefined
        ? `
          SELECT ${KB_COLUMNS}
          FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
          WHERE kb.category = ? AND kb_fts MATCH ?
          ORDER BY bm25(kb_fts)
          LIMIT ?`
        : `
          SELECT ${KB_COLUMNS}
          FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
          WHERE kb_fts MATCH ?
          ORDER BY bm25(kb_fts)
          LIMIT ?`
      const params: Array<string | number> = category !== undefined ? [category, match, limit] : [match, limit]
      const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
      merge(rows.map(rowToKbRow))
    } catch {
      // FTS 异常（如 trigram 不支持）→ 后续走 LIKE 兜底。
    }
  }

  // ② 全部词段 AND 补足。
  if (segments.length >= 2) {
    merge(querySegments(db, segments, 'AND', category, limit))
  }

  // 已有结果即停止放宽（放宽只为避免「查不到」）。
  if (out.length > 0) return out.slice(0, limit)

  // ③ 剔除库内无命中的词段后再 AND。
  const alive = segments.filter((s) => segmentHasHit(db, s, category))
  if (alive.length === 0) return []
  if (alive.length !== segments.length) {
    merge(querySegments(db, alive, 'AND', category, limit))
    if (out.length > 0) return out.slice(0, limit)
  }

  // ④ 退 OR（仅对仍有命中的词段）。
  if (alive.length >= 2) {
    merge(querySegments(db, alive, 'OR', category, limit))
  }

  // ⑤ 单段兜底（LIKE 子串）。
  if (out.length === 0 && alive.length === 1) {
    merge(querySegments(db, alive, 'AND', category, limit))
  }

  return out.slice(0, limit)
}

/** 删除条目（同步 FTS）。 */
export function deleteEntry(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM kb WHERE id = ?').run(id)
  ftsDelete(db, id)
}

/**
 * 分类重命名：把该分类下所有条目的 category 字段更新为新名称。
 * @returns 受影响条目数。
 */
export function renameCategory(db: DatabaseSync, oldName: string, newName: string): number {
  const result = db.prepare(
    "UPDATE kb SET category = ?, updated_at = datetime('now') WHERE category = ?",
  ).run(newName, oldName)
  return Number(result.changes)
}

/**
 * 文件移动：把某 source 下所有条目的 category 更新为目标分类。
 * @returns 受影响条目数。
 */
export function moveFile(db: DatabaseSync, source: string, category: string): number {
  const result = db.prepare(
    "UPDATE kb SET category = ?, updated_at = datetime('now') WHERE source = ?",
  ).run(category, source)
  return Number(result.changes)
}

/**
 * 文件重命名：更新某 source 下所有条目的 source 字段，
 * 并把条目名中的旧文件名前缀替换为新文件名。
 * @returns 受影响条目数。
 */
export function renameFile(db: DatabaseSync, source: string, newSource: string): number {
  const rows = db.prepare('SELECT id, name FROM kb WHERE source = ?').all(source) as Array<{ id: number; name: string }>
  const prefix = `${source} · `
  const update = db.prepare("UPDATE kb SET source = ?, name = ?, updated_at = datetime('now') WHERE id = ?")
  for (const row of rows) {
    const newName = row.name.startsWith(prefix) ? `${newSource} · ${row.name.slice(prefix.length)}` : row.name
    update.run(newSource, newName, row.id)
  }
  return rows.length
}

/**
 * ── 自定义分类（动态目录） ────────────────────────────────────────────────
 * 分类体系 = 配置默认值 ∪ 条目实际出现的分类 ∪ 用户手动新建的空目录（存 meta 表）。
 * 这样"新建目录 / 删除空目录"不依赖静态配置，持久化在知识库内。
 */

const META_CUSTOM_CATEGORIES = 'custom_categories'

/** 读取用户手动新建的分类列表（含空目录）。 */
export function getCustomCategories(db: DatabaseSync): string[] {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(META_CUSTOM_CATEGORIES) as { value: string } | undefined
  if (row === undefined) return []
  try {
    const parsed = JSON.parse(row.value) as unknown
    return Array.isArray(parsed) ? parsed.filter((n): n is string => typeof n === 'string') : []
  } catch {
    return []
  }
}

function setCustomCategories(db: DatabaseSync, list: string[]): void {
  db.prepare(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(META_CUSTOM_CATEGORIES, JSON.stringify(list))
}

/** 新建分类（空目录）。返回是否实际新增（重名返回 false）。 */
export function addCategory(db: DatabaseSync, name: string): boolean {
  const trimmed = name.trim()
  if (trimmed === '') return false
  const list = getCustomCategories(db)
  if (list.includes(trimmed)) return false
  list.push(trimmed)
  setCustomCategories(db, list)
  return true
}

/** 删除空目录。若目录下有条目返回 false（拒绝删除）。 */
export function removeCategory(db: DatabaseSync, name: string): boolean {
  const row = db.prepare('SELECT COUNT(*) AS n FROM kb WHERE category = ?').get(name) as { n: number }
  if (row.n > 0) return false
  const list = getCustomCategories(db).filter((n) => n !== name)
  setCustomCategories(db, list)
  return true
}

/**
 * ── 通用 meta 读写 ──────────────────────────────────────────────────────
 * meta 表是 key/value 文本存储。这里提供通用出口，供跨插件行共享状态
 * （host 工具行写、web 端点行读——两行各持一个连接，但指向同一个 SQLite 文件）。
 */
export function getMeta(db: DatabaseSync, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value
}

export function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value)
}

/**
 * ── 同步进度（跨插件行） ──────────────────────────────────────────────────
 *
 * 扫描器只在 host 工具行运行；Web UI 走 web 端点行。两者用同一个 SQLite 文件，
 * 所以扫描器把进度写进 meta，Web 端读出来即可显示「同步中 x/y」——不需要 IPC。
 * 首屏切到映射模式时，扫描刚在后台起跑，这份进度正是"首次加载会卡一下"的提示来源。
 */
const META_SYNC_STATUS = 'sync_status'

/** 一轮同步的进度快照。 */
export interface SyncStatus {
  /** 是否有同步正在进行。 */
  running: boolean
  /** 触发原因（启动扫描 / 定时兜底 / 手动同步…）。 */
  reason: string
  /** 本轮预计文件总数（未知时为 0）。 */
  total: number
  /** 已处理文件数。 */
  done: number
  /** 新增/更新/失败计数（供进度文案）。 */
  added: number
  updated: number
  failed: number
  /** 本轮开始与结束时间戳（毫秒）。 */
  startedAt: number
  finishedAt: number | null
}

/** 写入同步进度（host 行调用）。 */
export function setSyncStatus(db: DatabaseSync, status: SyncStatus): void {
  setMeta(db, META_SYNC_STATUS, JSON.stringify(status))
}

/**
 * 读取同步进度（web 行调用）。
 *
 * 兜底：meta 里没有记录、或记录陈旧（超过 staleMs 仍是 running，多半是宿主
 * 被强杀留下的脏值）→ 返回 null，让 UI 不显示"同步中"。
 */
export function getSyncStatus(db: DatabaseSync, staleMs = 5 * 60 * 1000): SyncStatus | null {
  const raw = getMeta(db, META_SYNC_STATUS)
  if (raw === undefined) return null
  try {
    const parsed = JSON.parse(raw) as SyncStatus
    if (typeof parsed.running !== 'boolean' || typeof parsed.startedAt !== 'number') return null
    // running 但长时间没更新 → 视为脏数据（宿主异常退出没来得及收尾）。
    if (parsed.running) {
      const anchor = Math.max(parsed.startedAt, parsed.finishedAt ?? 0)
      if (Date.now() - anchor > staleMs) return null
    }
    return parsed
  } catch {
    return null
  }
}

/** 分类删除（含级联）的三种结果。 */
export type DeleteCategoryResult =
  | { status: 'deleted'; entries: number; files: number; monitoredFiles: number }
  | { status: 'needs-confirm'; entries: number; files: number; monitoredFiles: number }
  | { status: 'not-found' }

/**
 * 删除目录（分类）。
 *
 * 三态返回而非抛错：调用方无法忽略「需要确认」这一分支。
 *   - `not-found`      : 该分类既无条目也不在自定义目录列表里。
 *   - `needs-confirm`  : 目录非空且未给 force，**不删除任何数据**，只返回计数供 UI 二次确认。
 *   - `deleted`        : 已删除条目、`kb_file` 行，并从自定义目录列表移除。
 *
 * @param name  分类名。
 * @param force 是否确认级联删除。
 */
export function deleteCategory(db: DatabaseSync, name: string, force: boolean): DeleteCategoryResult {
  const sources = (db.prepare('SELECT DISTINCT source FROM kb WHERE category = ?').all(name) as Array<{ source: string | null }>)
    .map((row) => row.source)
    .filter((source): source is string => source !== null && source !== '')
  const entries = (db.prepare('SELECT COUNT(*) AS n FROM kb WHERE category = ?').get(name) as { n: number }).n
  const inCustom = getCustomCategories(db).includes(name)
  if (entries === 0 && !inCustom) return { status: 'not-found' }

  // 统计其中来自监控目录的文件数（kb_file.root_label 非空）。
  let monitoredFiles = 0
  const stateStmt = db.prepare("SELECT root_label FROM kb_file WHERE source = ? AND root_label <> ''")
  for (const source of sources) {
    if (stateStmt.get(source) !== undefined) monitoredFiles++
  }

  if (entries > 0 && !force) {
    return { status: 'needs-confirm', entries, files: sources.length, monitoredFiles }
  }

  const ids = db.prepare('SELECT id FROM kb WHERE category = ?').all(name) as Array<{ id: number }>
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM kb WHERE category = ?').run(name)
    const deleteState = db.prepare('DELETE FROM kb_file WHERE source = ?')
    for (const source of sources) deleteState.run(source)
    db.exec('COMMIT')
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // 回滚失败保留原始错误。
    }
    throw error
  }
  // FTS 是外部内容表，必须逐条显式同步（事务外做，保持与既有 deleteEntry 一致）。
  for (const { id } of ids) ftsDelete(db, id)
  setCustomCategories(db, getCustomCategories(db).filter((c) => c !== name))
  return { status: 'deleted', entries: ids.length, files: sources.length, monitoredFiles }
}

/** 分类重命名时，同步更新自定义分类列表中的名字。 */
export function renameCustomCategory(db: DatabaseSync, oldName: string, newName: string): void {
  const list = getCustomCategories(db)
  const idx = list.indexOf(oldName)
  if (idx !== -1) {
    list[idx] = newName
    setCustomCategories(db, list)
  }
}

/** 删除整个文件（该 source 下所有条目）。@returns 删除条目数。 */
export function deleteFile(db: DatabaseSync, source: string): number {
  const ids = db.prepare('SELECT id FROM kb WHERE source = ?').all(source) as Array<{ id: number }>
  const deleted = Number(db.prepare('DELETE FROM kb WHERE source = ?').run(source).changes)
  for (const { id } of ids) ftsDelete(db, id)
  return deleted
}

// ── 维护：索引重建与健康检查 ──────────────────────────────────────────────

/**
 * 全量重建 FTS 索引。
 *
 * 与 `syncFts` 的区别：那个只在行数不一致时自动全量回填；本函数是**无条件重建**，
 * 供设置面板的「重建索引」按钮使用——行数一致但内容损坏（如外部内容表被写坏）
 * 时，只有无条件重建能修好。
 *
 * @returns 重建后的索引行数。
 */
export function rebuildFts(db: DatabaseSync): number {
  db.exec("INSERT INTO kb_fts(kb_fts) VALUES ('delete-all')")
  const rows = db.prepare('SELECT id, name, summary, payload, tags FROM kb').all() as Array<{
    id: number; name: string; summary: string; payload: string; tags: string
  }>
  const insert = db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)')
  for (const row of rows) insert.run(row.id, row.name, row.summary, row.payload, row.tags)
  return rows.length
}

/** 健康检查结果。 */
export interface KbHealth {
  /** kb 表条目数。 */
  entries: number
  /** kb_fts 索引行数。 */
  ftsRows: number
  /**
   * FTS 索引是否健康。
   *
   * 注意：不能只比 `COUNT(*)`。kb_fts 是**外部内容表**，对它的 COUNT 会回落到
   * 统计 `kb` 表行数——即使内部索引被 `delete-all` 清空，计数依然相等。
   * 因此这里用两个真实探测：
   *   1. 行数是否一致（能发现数据与索引脱节）；
   *   2. 抽样 `MATCH` 能否命中（能发现索引被清空但数据还在）。
   */
  ftsConsistent: boolean
  /** 抽样探测的样本数（0 表示库为空，无从探测）。 */
  ftsProbeSamples: number
  /** kb_file 表行数。 */
  fileStates: number
  /** 状态为 ok 但库中已无条目的 source 数（不一致记录）。 */
  orphanFileStates: number
  /** 分类数。 */
  categories: number
  /** 数据库文件大小（字节）；文件不存在时为 null。 */
  dbSizeBytes: number | null
  /** 当前 journal_mode。 */
  journalMode: string
  /** 数据库文件路径。 */
  dbPath: string
}

/**
 * 健康检查：不修改任何数据，只读取一致性与容量信息。
 *
 * @param db 已打开的数据库。
 * @param dbPath 数据库文件路径（用于统计大小）。
 */
export function checkHealth(db: DatabaseSync, dbPath?: string): KbHealth {
  const entries = (db.prepare('SELECT COUNT(*) AS n FROM kb').get() as { n: number }).n
  const ftsRows = (db.prepare('SELECT COUNT(*) AS n FROM kb_fts').get() as { n: number }).n
  const fileStates = (db.prepare('SELECT COUNT(*) AS n FROM kb_file').get() as { n: number }).n
  // 状态 ok 却查不到条目的记录：文件还在但内容没进库，属于不一致。
  const orphanFileStates = (db.prepare(`
    SELECT COUNT(*) AS n FROM kb_file f
    WHERE f.status = 'ok' AND NOT EXISTS (SELECT 1 FROM kb WHERE kb.source = f.source)
  `).get() as { n: number }).n
  const categories = (db.prepare('SELECT COUNT(DISTINCT category) AS n FROM kb').get() as { n: number }).n
  let journalMode = 'unknown'
  try {
    journalMode = String((db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string }).journal_mode ?? 'unknown')
  } catch {
    // 某些介质查询 PRAGMA 会失败，不影响健康检查的其余部分。
  }
  let dbSizeBytes: number | null = null
  if (dbPath !== undefined && existsSync(dbPath)) {
    try {
      dbSizeBytes = statSync(dbPath).size
    } catch {
      dbSizeBytes = null
    }
  }

  const probe = probeFts(db, entries)

  return {
    entries,
    ftsRows,
    ftsConsistent: entries === ftsRows && probe.healthy,
    ftsProbeSamples: probe.samples,
    fileStates,
    orphanFileStates,
    categories,
    dbSizeBytes,
    journalMode,
    dbPath: dbPath ?? '',
  }
}

/**
 * 抽样探测 FTS 索引是否真的可用。
 *
 * 外部内容表的 COUNT 不可信（会回落到主表），所以取若干条真实条目的名称做
 * `MATCH` 探测：库中有的内容应当在索引里也能搜到。
 *
 * @returns `healthy` = 探测无异常；`samples` = 实际探测条数。
 */
function probeFts(db: DatabaseSync, entries: number): { healthy: boolean; samples: number } {
  if (entries === 0) return { healthy: true, samples: 0 }
  const rows = db.prepare('SELECT name FROM kb ORDER BY id DESC LIMIT 3').all() as Array<{ name: string }>
  let samples = 0
  for (const row of rows) {
    // trigram 分词器需要至少 3 个字符；名称通常够长，短名直接跳过。
    const needle = row.name.slice(0, 40)
    if (needle.length < 3) continue
    samples++
    try {
      const hit = db.prepare('SELECT rowid FROM kb_fts WHERE kb_fts MATCH ? LIMIT 1').get(`"${needle.replaceAll('"', '""')}"`)
      if (hit === undefined) return { healthy: false, samples }
    } catch {
      // MATCH 抛错（索引损坏）本身就是不健康。
      return { healthy: false, samples }
    }
  }
  return { healthy: true, samples }
}

/**
 * ── 文件同步状态（kb_file）────────────────────────────────────────────────
 * 扫描器用这些函数做增量判断、失败留存与状态展示。
 */

/** 读取全部文件同步状态。 */
export function listFileStates(db: DatabaseSync): KbFileRow[] {
  const rows = db.prepare(`
    SELECT source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at
    FROM kb_file ORDER BY updated_at DESC, source
  `).all() as Record<string, unknown>[]
  return rows.map((row) => ({
    source: row.source as string,
    rootLabel: row.root_label as string,
    relPath: row.rel_path as string,
    mtimeMs: Number(row.mtime_ms),
    size: Number(row.size),
    status: (row.status as KbFileRow['status']) ?? 'ok',
    message: (row.message as string | null) ?? null,
    chunks: Number(row.chunks),
    updatedAt: row.updated_at as string,
  }))
}

/** 读取单个文件的同步状态（增量判断用）。 */
export function getFileState(db: DatabaseSync, source: string): KbFileRow | undefined {
  const row = db.prepare('SELECT source FROM kb_file WHERE source = ?').get(source) as { source: string } | undefined
  if (row === undefined) return undefined
  return listFileStateRow(db, source)
}

function listFileStateRow(db: DatabaseSync, source: string): KbFileRow | undefined {
  const row = db.prepare(`
    SELECT source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at
    FROM kb_file WHERE source = ?
  `).get(source) as Record<string, unknown> | undefined
  if (row === undefined) return undefined
  return {
    source: row.source as string,
    rootLabel: row.root_label as string,
    relPath: row.rel_path as string,
    mtimeMs: Number(row.mtime_ms),
    size: Number(row.size),
    status: (row.status as KbFileRow['status']) ?? 'ok',
    message: (row.message as string | null) ?? null,
    chunks: Number(row.chunks),
    updatedAt: row.updated_at as string,
  }
}

/** 写一条文件同步状态（覆盖式）。 */
export function upsertFileState(
  db: DatabaseSync,
  input: {
    source: string
    rootLabel: string
    relPath: string
    mtimeMs: number
    size: number
    status: KbFileRow['status']
    message?: string | null
    chunks: number
  },
): void {
  db.prepare(`
    INSERT INTO kb_file (source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(source) DO UPDATE SET
      root_label = excluded.root_label,
      rel_path   = excluded.rel_path,
      mtime_ms   = excluded.mtime_ms,
      size       = excluded.size,
      status     = excluded.status,
      message    = excluded.message,
      chunks     = excluded.chunks,
      updated_at = datetime('now')
  `).run(
    input.source, input.rootLabel, input.relPath, input.mtimeMs, input.size,
    input.status, input.message ?? null, input.chunks,
  )
}

/** 删除一个文件的同步状态（文件从磁盘消失时）。 */
export function deleteFileState(db: DatabaseSync, source: string): void {
  db.prepare('DELETE FROM kb_file WHERE source = ?').run(source)
}

/**
 * 替换一个文件在知识库中的全部条目（重新扫描时用）。
 *
 * 语义是「先清空该 source 的旧条目，再写入新切块」——这比逐条 upsert 更准确：
 * 文件改短后，旧的多余切块必须被删掉，否则会残留过期内容。
 * 整个过程在一个事务里，避免中途失败留下半套数据。
 *
 * @returns 写入的条目数。
 */
export function replaceFileEntries(
  db: DatabaseSync,
  source: string,
  entries: ReadonlyArray<Omit<KbEntryInput, 'source'>>,
): number {
  db.exec('BEGIN')
  try {
    // 先删旧条目（含 FTS）。
    const ids = db.prepare('SELECT id FROM kb WHERE source = ?').all(source) as Array<{ id: number }>
    if (ids.length > 0) {
      db.prepare('DELETE FROM kb WHERE source = ?').run(source)
      for (const { id } of ids) ftsDelete(db, id)
    }
    // 再插入新条目。沿用 upsertEntry 的 (source, name) 唯一索引语义。
    const insert = db.prepare(`
      INSERT INTO kb (category, name, summary, payload, tags, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `)
    const insertFts = db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)')
    for (const entry of entries) {
      const tags = JSON.stringify(entry.tags ?? [])
      const payload = typeof entry.payload === 'string' ? entry.payload : JSON.stringify(entry.payload)
      const result = insert.run(entry.category, entry.name, entry.summary, payload, tags, source)
      const id = Number(result.lastInsertRowid)
      insertFts.run(id, entry.name, entry.summary, payload, tags)
    }
    db.exec('COMMIT')
    return entries.length
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // 回滚失败时保留原始错误。
    }
    throw error
  }
}

/** 某 source 现有条目的分类（用于重扫时保留用户手动归的类）。 */
export function getFileCategory(db: DatabaseSync, source: string): string | undefined {
  const row = db.prepare(
    'SELECT category FROM kb WHERE source = ? ORDER BY id LIMIT 1',
  ).get(source) as { category: string } | undefined
  return row?.category
}

/** 按 rootLabel 汇总文件状态（UI 展示用）。 */
export function summarizeFileStates(db: DatabaseSync): Array<{
  rootLabel: string
  total: number
  ok: number
  error: number
  skipped: number
  chunks: number
}> {
  const rows = db.prepare(`
    SELECT root_label,
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok,
           SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error,
           SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped,
           SUM(chunks) AS chunks
    FROM kb_file GROUP BY root_label ORDER BY root_label
  `).all() as Array<Record<string, unknown>>
  return rows.map((row) => ({
    rootLabel: (row.root_label as string) ?? '',
    total: Number(row.total ?? 0),
    ok: Number(row.ok ?? 0),
    error: Number(row.error ?? 0),
    skipped: Number(row.skipped ?? 0),
    chunks: Number(row.chunks ?? 0),
  }))
}

/** 列出解析失败/跳过的文件（UI 展示原因）。 */
export function listProblemFiles(db: DatabaseSync, limit = 100): KbFileRow[] {
  const rows = db.prepare(`
    SELECT source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at
    FROM kb_file WHERE status <> 'ok' ORDER BY updated_at DESC LIMIT ?
  `).all(limit) as Record<string, unknown>[]
  return rows.map((row) => ({
    source: row.source as string,
    rootLabel: row.root_label as string,
    relPath: row.rel_path as string,
    mtimeMs: Number(row.mtime_ms),
    size: Number(row.size),
    status: (row.status as KbFileRow['status']) ?? 'ok',
    message: (row.message as string | null) ?? null,
    chunks: Number(row.chunks),
    updatedAt: row.updated_at as string,
  }))
}
