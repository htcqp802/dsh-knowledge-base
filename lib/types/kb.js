/**
 * dsh-knowledge-base — SQLite 知识库核心（通用）。
 *
 * 数据文件：$DSH_HOME/knowledge-base/kb.sqlite（默认 ~/.dsh/knowledge-base/kb.sqlite）。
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
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
/** 知识库根目录。 */
export function kbRoot() {
    const home = process.env.DSH_HOME ?? join(homedir(), '.dsh');
    return join(home, 'knowledge-base');
}
/** 知识库数据文件绝对路径。 */
export function kbPath() {
    return join(kbRoot(), 'kb.sqlite');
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
`;
/** 打开（必要时创建）知识库，并保证 FTS 索引与数据一致。 */
export function openKb() {
    const path = kbPath();
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    // WAL：允许读写并发（扫描线程写 + Web 读取互不阻塞）。
    // busy_timeout：拿到锁冲突时等待而不是立刻抛 SQLITE_BUSY。
    try {
        db.exec('PRAGMA journal_mode = WAL');
        db.exec('PRAGMA busy_timeout = 5000');
        db.exec('PRAGMA synchronous = NORMAL');
    }
    catch {
        // 旧文件系统或只读介质不支持 WAL 时退回默认模式，不影响功能。
    }
    db.exec(SCHEMA);
    syncFts(db);
    return db;
}
// ── FTS5 同步 ──────────────────────────────────────────────────────────────
/** 写一行 FTS 索引（外部内容表：按 rowid 对应 kb.id）。 */
function ftsInsert(db, id, name, summary, payload, tags) {
    db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)')
        .run(id, name, summary, payload, tags);
}
/** 删除一行 FTS 索引。对不存在的 rowid 必须先跳过——外部内容表对不存在行执行 'delete' 会损坏整个索引（SQLite FTS5 已知坑）。 */
function ftsDelete(db, id) {
    const row = db.prepare('SELECT rowid FROM kb_fts WHERE rowid = ?').get(id);
    if (row === undefined)
        return;
    db.prepare("INSERT INTO kb_fts(kb_fts, rowid, name, summary, payload, tags) VALUES ('delete', ?, '', '', '', '')")
        .run(id);
}
/** 索引与数据行数不一致时全量重建（首次升级/异常恢复）。 */
function syncFts(db) {
    const dataCount = db.prepare('SELECT COUNT(*) AS n FROM kb').get().n;
    const ftsCount = db.prepare('SELECT COUNT(*) AS n FROM kb_fts').get().n;
    if (dataCount === ftsCount)
        return;
    db.exec("INSERT INTO kb_fts(kb_fts) VALUES ('delete-all')");
    const rows = db.prepare('SELECT id, name, summary, payload, tags FROM kb').all();
    const insert = db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)');
    for (const row of rows) {
        insert.run(row.id, row.name, row.summary, row.payload, row.tags);
    }
}
function rowToKbRow(row) {
    return {
        id: row.id,
        category: row.category,
        name: row.name,
        summary: row.summary,
        payload: row.payload,
        tags: JSON.parse(row.tags || '[]'),
        source: row.source ?? null,
        updatedAt: row.updated_at,
    };
}
/**
 * 写入一条知识条目（同名同来源 = 覆盖更新）。
 * @returns 条目 id。
 */
export function upsertEntry(db, input) {
    const tags = JSON.stringify(input.tags ?? []);
    const payload = typeof input.payload === 'string' ? input.payload : JSON.stringify(input.payload);
    if (input.source !== undefined) {
        // 显式分支（不能用 ON CONFLICT + 无脑 delete/insert）：
        // 全新库第一次插入时 FTS 索引为空，对不存在的 rowid 执行 'delete' 会把外部内容表损坏为 malformed。
        const existing = db.prepare('SELECT id FROM kb WHERE source = ? AND name = ?').get(input.source, input.name);
        if (existing !== undefined) {
            db.prepare(`
        UPDATE kb SET category = ?, summary = ?, payload = ?, tags = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(input.category, input.summary, payload, tags, existing.id);
            ftsDelete(db, existing.id);
            ftsInsert(db, existing.id, input.name, input.summary, payload, tags);
            return existing.id;
        }
        const result = db.prepare(`
      INSERT INTO kb (category, name, summary, payload, tags, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(input.category, input.name, input.summary, payload, tags, input.source);
        const id = Number(result.lastInsertRowid);
        ftsInsert(db, id, input.name, input.summary, payload, tags);
        return id;
    }
    const result = db.prepare(`
    INSERT INTO kb (category, name, summary, payload, tags, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
  `).run(input.category, input.name, input.summary, payload, tags);
    const id = Number(result.lastInsertRowid);
    ftsInsert(db, id, input.name, input.summary, payload, tags);
    return id;
}
/** 更新条目的分类与标签（同步 FTS：tags 变化）。 */
export function updateEntry(db, id, category, tags) {
    db.prepare('UPDATE kb SET category = ?, tags = ?, updated_at = datetime(\'now\') WHERE id = ?')
        .run(category, JSON.stringify(tags ?? []), id);
    const row = db.prepare('SELECT name, summary, payload FROM kb WHERE id = ?').get(id);
    if (row !== undefined) {
        ftsDelete(db, id);
        ftsInsert(db, id, row.name, row.summary, row.payload, JSON.stringify(tags ?? []));
    }
}
/** 列出条目（可按 category 过滤，按更新时间倒序）。 */
export function listEntries(db, category) {
    const where = category !== undefined && category !== '' ? 'WHERE category = ?' : '';
    const params = [];
    if (category !== undefined && category !== '')
        params.push(category);
    const rows = db.prepare(`
    SELECT id, category, name, summary, payload, tags, source, updated_at
    FROM kb ${where}
    ORDER BY updated_at DESC, id DESC
    LIMIT 1000
  `).all(...params);
    return rows.map(rowToKbRow);
}
/**
 * 关键词检索：优先 FTS5（trigram，中文 3 字滑窗子串匹配 + BM25 相关度排序）；
 * 查询词不足 3 字符或 FTS 异常/无结果时回退 LIKE 子串匹配。可按 category 过滤。
 */
export function searchKb(db, args) {
    const q = args.query.trim();
    if (q === '')
        return [];
    const category = args.category !== undefined && args.category !== '' ? args.category : undefined;
    // FTS5 路径（trigram 需要至少 3 个字符）。
    if (q.length >= 3) {
        try {
            const match = `"${q.replaceAll('"', '""')}"`;
            const sql = category !== undefined
                ? `
          SELECT kb.id, kb.category, kb.name, kb.summary, kb.payload, kb.tags, kb.source, kb.updated_at
          FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
          WHERE kb.category = ? AND kb_fts MATCH ?
          ORDER BY bm25(kb_fts)
          LIMIT 50`
                : `
          SELECT kb.id, kb.category, kb.name, kb.summary, kb.payload, kb.tags, kb.source, kb.updated_at
          FROM kb JOIN kb_fts ON kb_fts.rowid = kb.id
          WHERE kb_fts MATCH ?
          ORDER BY bm25(kb_fts)
          LIMIT 50`;
            const params = category !== undefined ? [category, match] : [match];
            const rows = db.prepare(sql).all(...params);
            if (rows.length > 0)
                return rows.map(rowToKbRow);
        }
        catch {
            // FTS 异常（如 trigram 不支持）→ 回退 LIKE。
        }
    }
    // LIKE 回退。
    const like = `%${q}%`;
    const where = category !== undefined
        ? 'category = ? AND (name LIKE ? OR summary LIKE ? OR payload LIKE ? OR tags LIKE ?)'
        : '(name LIKE ? OR summary LIKE ? OR payload LIKE ? OR tags LIKE ?)';
    const params = [];
    if (category !== undefined)
        params.push(category);
    params.push(like, like, like, like);
    const rows = db.prepare(`
    SELECT id, category, name, summary, payload, tags, source, updated_at
    FROM kb
    WHERE ${where}
    ORDER BY updated_at DESC, id DESC
    LIMIT 50
  `).all(...params);
    return rows.map(rowToKbRow);
}
/** 删除条目（同步 FTS）。 */
export function deleteEntry(db, id) {
    db.prepare('DELETE FROM kb WHERE id = ?').run(id);
    ftsDelete(db, id);
}
/**
 * 分类重命名：把该分类下所有条目的 category 字段更新为新名称。
 * @returns 受影响条目数。
 */
export function renameCategory(db, oldName, newName) {
    const result = db.prepare("UPDATE kb SET category = ?, updated_at = datetime('now') WHERE category = ?").run(newName, oldName);
    return Number(result.changes);
}
/**
 * 文件移动：把某 source 下所有条目的 category 更新为目标分类。
 * @returns 受影响条目数。
 */
export function moveFile(db, source, category) {
    const result = db.prepare("UPDATE kb SET category = ?, updated_at = datetime('now') WHERE source = ?").run(category, source);
    return Number(result.changes);
}
/**
 * 文件重命名：更新某 source 下所有条目的 source 字段，
 * 并把条目名中的旧文件名前缀替换为新文件名。
 * @returns 受影响条目数。
 */
export function renameFile(db, source, newSource) {
    const rows = db.prepare('SELECT id, name FROM kb WHERE source = ?').all(source);
    const prefix = `${source} · `;
    const update = db.prepare("UPDATE kb SET source = ?, name = ?, updated_at = datetime('now') WHERE id = ?");
    for (const row of rows) {
        const newName = row.name.startsWith(prefix) ? `${newSource} · ${row.name.slice(prefix.length)}` : row.name;
        update.run(newSource, newName, row.id);
    }
    return rows.length;
}
/**
 * ── 自定义分类（动态目录） ────────────────────────────────────────────────
 * 分类体系 = 配置默认值 ∪ 条目实际出现的分类 ∪ 用户手动新建的空目录（存 meta 表）。
 * 这样"新建目录 / 删除空目录"不依赖静态配置，持久化在知识库内。
 */
const META_CUSTOM_CATEGORIES = 'custom_categories';
/** 读取用户手动新建的分类列表（含空目录）。 */
export function getCustomCategories(db) {
    const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(META_CUSTOM_CATEGORIES);
    if (row === undefined)
        return [];
    try {
        const parsed = JSON.parse(row.value);
        return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'string') : [];
    }
    catch {
        return [];
    }
}
function setCustomCategories(db, list) {
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(META_CUSTOM_CATEGORIES, JSON.stringify(list));
}
/** 新建分类（空目录）。返回是否实际新增（重名返回 false）。 */
export function addCategory(db, name) {
    const trimmed = name.trim();
    if (trimmed === '')
        return false;
    const list = getCustomCategories(db);
    if (list.includes(trimmed))
        return false;
    list.push(trimmed);
    setCustomCategories(db, list);
    return true;
}
/** 删除空目录。若目录下有条目返回 false（拒绝删除）。 */
export function removeCategory(db, name) {
    const row = db.prepare('SELECT COUNT(*) AS n FROM kb WHERE category = ?').get(name);
    if (row.n > 0)
        return false;
    const list = getCustomCategories(db).filter((n) => n !== name);
    setCustomCategories(db, list);
    return true;
}
/** 分类重命名时，同步更新自定义分类列表中的名字。 */
export function renameCustomCategory(db, oldName, newName) {
    const list = getCustomCategories(db);
    const idx = list.indexOf(oldName);
    if (idx !== -1) {
        list[idx] = newName;
        setCustomCategories(db, list);
    }
}
/** 删除整个文件（该 source 下所有条目）。@returns 删除条目数。 */
export function deleteFile(db, source) {
    const ids = db.prepare('SELECT id FROM kb WHERE source = ?').all(source);
    const deleted = Number(db.prepare('DELETE FROM kb WHERE source = ?').run(source).changes);
    for (const { id } of ids)
        ftsDelete(db, id);
    return deleted;
}
/**
 * ── 文件同步状态（kb_file）────────────────────────────────────────────────
 * 扫描器用这些函数做增量判断、失败留存与状态展示。
 */
/** 读取全部文件同步状态。 */
export function listFileStates(db) {
    const rows = db.prepare(`
    SELECT source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at
    FROM kb_file ORDER BY updated_at DESC, source
  `).all();
    return rows.map((row) => ({
        source: row.source,
        rootLabel: row.root_label,
        relPath: row.rel_path,
        mtimeMs: Number(row.mtime_ms),
        size: Number(row.size),
        status: row.status ?? 'ok',
        message: row.message ?? null,
        chunks: Number(row.chunks),
        updatedAt: row.updated_at,
    }));
}
/** 读取单个文件的同步状态（增量判断用）。 */
export function getFileState(db, source) {
    const row = db.prepare('SELECT source FROM kb_file WHERE source = ?').get(source);
    if (row === undefined)
        return undefined;
    return listFileStateRow(db, source);
}
function listFileStateRow(db, source) {
    const row = db.prepare(`
    SELECT source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at
    FROM kb_file WHERE source = ?
  `).get(source);
    if (row === undefined)
        return undefined;
    return {
        source: row.source,
        rootLabel: row.root_label,
        relPath: row.rel_path,
        mtimeMs: Number(row.mtime_ms),
        size: Number(row.size),
        status: row.status ?? 'ok',
        message: row.message ?? null,
        chunks: Number(row.chunks),
        updatedAt: row.updated_at,
    };
}
/** 写一条文件同步状态（覆盖式）。 */
export function upsertFileState(db, input) {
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
  `).run(input.source, input.rootLabel, input.relPath, input.mtimeMs, input.size, input.status, input.message ?? null, input.chunks);
}
/** 删除一个文件的同步状态（文件从磁盘消失时）。 */
export function deleteFileState(db, source) {
    db.prepare('DELETE FROM kb_file WHERE source = ?').run(source);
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
export function replaceFileEntries(db, source, entries) {
    db.exec('BEGIN');
    try {
        // 先删旧条目（含 FTS）。
        const ids = db.prepare('SELECT id FROM kb WHERE source = ?').all(source);
        if (ids.length > 0) {
            db.prepare('DELETE FROM kb WHERE source = ?').run(source);
            for (const { id } of ids)
                ftsDelete(db, id);
        }
        // 再插入新条目。沿用 upsertEntry 的 (source, name) 唯一索引语义。
        const insert = db.prepare(`
      INSERT INTO kb (category, name, summary, payload, tags, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `);
        const insertFts = db.prepare('INSERT INTO kb_fts(rowid, name, summary, payload, tags) VALUES (?, ?, ?, ?, ?)');
        for (const entry of entries) {
            const tags = JSON.stringify(entry.tags ?? []);
            const payload = typeof entry.payload === 'string' ? entry.payload : JSON.stringify(entry.payload);
            const result = insert.run(entry.category, entry.name, entry.summary, payload, tags, source);
            const id = Number(result.lastInsertRowid);
            insertFts.run(id, entry.name, entry.summary, payload, tags);
        }
        db.exec('COMMIT');
        return entries.length;
    }
    catch (error) {
        try {
            db.exec('ROLLBACK');
        }
        catch {
            // 回滚失败时保留原始错误。
        }
        throw error;
    }
}
/** 某 source 现有条目的分类（用于重扫时保留用户手动归的类）。 */
export function getFileCategory(db, source) {
    const row = db.prepare('SELECT category FROM kb WHERE source = ? ORDER BY id LIMIT 1').get(source);
    return row?.category;
}
/** 按 rootLabel 汇总文件状态（UI 展示用）。 */
export function summarizeFileStates(db) {
    const rows = db.prepare(`
    SELECT root_label,
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok,
           SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error,
           SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped,
           SUM(chunks) AS chunks
    FROM kb_file GROUP BY root_label ORDER BY root_label
  `).all();
    return rows.map((row) => ({
        rootLabel: row.root_label ?? '',
        total: Number(row.total ?? 0),
        ok: Number(row.ok ?? 0),
        error: Number(row.error ?? 0),
        skipped: Number(row.skipped ?? 0),
        chunks: Number(row.chunks ?? 0),
    }));
}
/** 列出解析失败/跳过的文件（UI 展示原因）。 */
export function listProblemFiles(db, limit = 100) {
    const rows = db.prepare(`
    SELECT source, root_label, rel_path, mtime_ms, size, status, message, chunks, updated_at
    FROM kb_file WHERE status <> 'ok' ORDER BY updated_at DESC LIMIT ?
  `).all(limit);
    return rows.map((row) => ({
        source: row.source,
        rootLabel: row.root_label,
        relPath: row.rel_path,
        mtimeMs: Number(row.mtime_ms),
        size: Number(row.size),
        status: row.status ?? 'ok',
        message: row.message ?? null,
        chunks: Number(row.chunks),
        updatedAt: row.updated_at,
    }));
}
//# sourceMappingURL=kb.js.map