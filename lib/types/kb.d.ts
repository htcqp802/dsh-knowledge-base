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
export interface KbSearchArgs {
    query: string;
    category?: string;
}
export interface KbRow {
    id: number;
    category: string;
    name: string;
    summary: string;
    payload: string;
    tags: string[];
    source: string | null;
    updatedAt: string;
}
/** 文件同步状态（kb_file 表的一行）。 */
export interface KbFileRow {
    source: string;
    rootLabel: string;
    relPath: string;
    mtimeMs: number;
    size: number;
    /** ok = 已入库；skipped = 主动跳过；error = 解析失败。 */
    status: 'ok' | 'skipped' | 'error';
    message: string | null;
    chunks: number;
    updatedAt: string;
}
export interface KbEntryInput {
    category: string;
    name: string;
    summary: string;
    payload: string;
    tags?: string[];
    source?: string;
}
/** 知识库根目录。 */
export declare function kbRoot(): string;
/** 知识库数据文件绝对路径。 */
export declare function kbPath(): string;
/** 打开（必要时创建）知识库，并保证 FTS 索引与数据一致。 */
export declare function openKb(): DatabaseSync;
/**
 * 写入一条知识条目（同名同来源 = 覆盖更新）。
 * @returns 条目 id。
 */
export declare function upsertEntry(db: DatabaseSync, input: KbEntryInput): number;
/** 更新条目的分类与标签（同步 FTS：tags 变化）。 */
export declare function updateEntry(db: DatabaseSync, id: number, category: string, tags?: string[]): void;
/** 列出条目（可按 category 过滤，按更新时间倒序）。 */
export declare function listEntries(db: DatabaseSync, category?: string): KbRow[];
/**
 * 关键词检索：优先 FTS5（trigram，中文 3 字滑窗子串匹配 + BM25 相关度排序）；
 * 查询词不足 3 字符或 FTS 异常/无结果时回退 LIKE 子串匹配。可按 category 过滤。
 */
export declare function searchKb(db: DatabaseSync, args: KbSearchArgs): KbRow[];
/** 删除条目（同步 FTS）。 */
export declare function deleteEntry(db: DatabaseSync, id: number): void;
/**
 * 分类重命名：把该分类下所有条目的 category 字段更新为新名称。
 * @returns 受影响条目数。
 */
export declare function renameCategory(db: DatabaseSync, oldName: string, newName: string): number;
/**
 * 文件移动：把某 source 下所有条目的 category 更新为目标分类。
 * @returns 受影响条目数。
 */
export declare function moveFile(db: DatabaseSync, source: string, category: string): number;
/**
 * 文件重命名：更新某 source 下所有条目的 source 字段，
 * 并把条目名中的旧文件名前缀替换为新文件名。
 * @returns 受影响条目数。
 */
export declare function renameFile(db: DatabaseSync, source: string, newSource: string): number;
/** 读取用户手动新建的分类列表（含空目录）。 */
export declare function getCustomCategories(db: DatabaseSync): string[];
/** 新建分类（空目录）。返回是否实际新增（重名返回 false）。 */
export declare function addCategory(db: DatabaseSync, name: string): boolean;
/** 删除空目录。若目录下有条目返回 false（拒绝删除）。 */
export declare function removeCategory(db: DatabaseSync, name: string): boolean;
/** 分类重命名时，同步更新自定义分类列表中的名字。 */
export declare function renameCustomCategory(db: DatabaseSync, oldName: string, newName: string): void;
/** 删除整个文件（该 source 下所有条目）。@returns 删除条目数。 */
export declare function deleteFile(db: DatabaseSync, source: string): number;
/**
 * ── 文件同步状态（kb_file）────────────────────────────────────────────────
 * 扫描器用这些函数做增量判断、失败留存与状态展示。
 */
/** 读取全部文件同步状态。 */
export declare function listFileStates(db: DatabaseSync): KbFileRow[];
/** 读取单个文件的同步状态（增量判断用）。 */
export declare function getFileState(db: DatabaseSync, source: string): KbFileRow | undefined;
/** 写一条文件同步状态（覆盖式）。 */
export declare function upsertFileState(db: DatabaseSync, input: {
    source: string;
    rootLabel: string;
    relPath: string;
    mtimeMs: number;
    size: number;
    status: KbFileRow['status'];
    message?: string | null;
    chunks: number;
}): void;
/** 删除一个文件的同步状态（文件从磁盘消失时）。 */
export declare function deleteFileState(db: DatabaseSync, source: string): void;
/**
 * 替换一个文件在知识库中的全部条目（重新扫描时用）。
 *
 * 语义是「先清空该 source 的旧条目，再写入新切块」——这比逐条 upsert 更准确：
 * 文件改短后，旧的多余切块必须被删掉，否则会残留过期内容。
 * 整个过程在一个事务里，避免中途失败留下半套数据。
 *
 * @returns 写入的条目数。
 */
export declare function replaceFileEntries(db: DatabaseSync, source: string, entries: ReadonlyArray<Omit<KbEntryInput, 'source'>>): number;
/** 某 source 现有条目的分类（用于重扫时保留用户手动归的类）。 */
export declare function getFileCategory(db: DatabaseSync, source: string): string | undefined;
/** 按 rootLabel 汇总文件状态（UI 展示用）。 */
export declare function summarizeFileStates(db: DatabaseSync): Array<{
    rootLabel: string;
    total: number;
    ok: number;
    error: number;
    skipped: number;
    chunks: number;
}>;
/** 列出解析失败/跳过的文件（UI 展示原因）。 */
export declare function listProblemFiles(db: DatabaseSync, limit?: number): KbFileRow[];
//# sourceMappingURL=kb.d.ts.map