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
import { DatabaseSync } from 'node:sqlite';
/** 打开数据库时的运行参数（来自共享配置）。 */
export interface KbRuntimeOptions {
    /** 数据库文件绝对路径；空/未提供则用默认位置。 */
    dbPath?: string;
    /** 列表条数上限。 */
    listLimit?: number;
    /** 检索条数上限。 */
    searchLimit?: number;
}
export interface KbSearchArgs {
    query: string;
    category?: string;
    /** 检索结果条数上限（覆盖打开时的默认值）。 */
    limit?: number;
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
/** 知识库根目录（配置、inbox 临时目录、默认数据库所在）。 */
export declare function kbRoot(): string;
/**
 * 知识库数据文件绝对路径。
 *
 * @param override 配置里的 dbPath；空则用默认位置。
 */
export declare function kbPath(override?: string): string;
/**
 * 打开（必要时创建）知识库，并保证 FTS 索引与数据一致。
 *
 * @param options 来自共享配置的运行参数（dbPath 等）。
 */
export declare function openKb(options?: KbRuntimeOptions): DatabaseSync;
/**
 * 写入一条知识条目（同名同来源 = 覆盖更新）。
 * @returns 条目 id。
 */
export declare function upsertEntry(db: DatabaseSync, input: KbEntryInput): number;
/** 更新条目的分类与标签（同步 FTS：tags 变化）。 */
export declare function updateEntry(db: DatabaseSync, id: number, category: string, tags?: string[]): void;
/**
 * 列出条目（可按 category 过滤，按更新时间倒序）。
 *
 * @param limit 返回条数上限（默认取 SETTINGS_DEFAULTS.listLimit）。
 */
export declare function listEntries(db: DatabaseSync, category?: string, limit?: number): KbRow[];
/**
 * 关键词检索：先整串短语精确命中，再拆词 AND 补足；AND 无结果时逐级放宽
 * （剔除库内无命中的词段 → 退 OR）。FTS5 使用 trigram 分词器，词段不足
 * 3 字符或 FTS 异常时回退 LIKE 子串匹配。可按 category 过滤。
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
/**
 * ── 通用 meta 读写 ──────────────────────────────────────────────────────
 * meta 表是 key/value 文本存储。这里提供通用出口，供跨插件行共享状态
 * （host 工具行写、web 端点行读——两行各持一个连接，但指向同一个 SQLite 文件）。
 */
export declare function getMeta(db: DatabaseSync, key: string): string | undefined;
export declare function setMeta(db: DatabaseSync, key: string, value: string): void;
/** 一轮同步的进度快照。 */
export interface SyncStatus {
    /** 是否有同步正在进行。 */
    running: boolean;
    /** 触发原因（启动扫描 / 定时兜底 / 手动同步…）。 */
    reason: string;
    /** 本轮预计文件总数（未知时为 0）。 */
    total: number;
    /** 已处理文件数。 */
    done: number;
    /** 新增/更新/失败计数（供进度文案）。 */
    added: number;
    updated: number;
    failed: number;
    /** 本轮开始与结束时间戳（毫秒）。 */
    startedAt: number;
    finishedAt: number | null;
}
/** 写入同步进度（host 行调用）。 */
export declare function setSyncStatus(db: DatabaseSync, status: SyncStatus): void;
/**
 * 读取同步进度（web 行调用）。
 *
 * 兜底：meta 里没有记录、或记录陈旧（超过 staleMs 仍是 running，多半是宿主
 * 被强杀留下的脏值）→ 返回 null，让 UI 不显示"同步中"。
 */
export declare function getSyncStatus(db: DatabaseSync, staleMs?: number): SyncStatus | null;
/** 分类删除（含级联）的三种结果。 */
export type DeleteCategoryResult = {
    status: 'deleted';
    entries: number;
    files: number;
    monitoredFiles: number;
} | {
    status: 'needs-confirm';
    entries: number;
    files: number;
    monitoredFiles: number;
} | {
    status: 'not-found';
};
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
export declare function deleteCategory(db: DatabaseSync, name: string, force: boolean): DeleteCategoryResult;
/** 分类重命名时，同步更新自定义分类列表中的名字。 */
export declare function renameCustomCategory(db: DatabaseSync, oldName: string, newName: string): void;
/** 删除整个文件（该 source 下所有条目）。@returns 删除条目数。 */
export declare function deleteFile(db: DatabaseSync, source: string): number;
/**
 * 全量重建 FTS 索引。
 *
 * 与 `syncFts` 的区别：那个只在行数不一致时自动全量回填；本函数是**无条件重建**，
 * 供设置面板的「重建索引」按钮使用——行数一致但内容损坏（如外部内容表被写坏）
 * 时，只有无条件重建能修好。
 *
 * @returns 重建后的索引行数。
 */
export declare function rebuildFts(db: DatabaseSync): number;
/** 健康检查结果。 */
export interface KbHealth {
    /** kb 表条目数。 */
    entries: number;
    /** kb_fts 索引行数。 */
    ftsRows: number;
    /**
     * FTS 索引是否健康。
     *
     * 注意：不能只比 `COUNT(*)`。kb_fts 是**外部内容表**，对它的 COUNT 会回落到
     * 统计 `kb` 表行数——即使内部索引被 `delete-all` 清空，计数依然相等。
     * 因此这里用两个真实探测：
     *   1. 行数是否一致（能发现数据与索引脱节）；
     *   2. 抽样 `MATCH` 能否命中（能发现索引被清空但数据还在）。
     */
    ftsConsistent: boolean;
    /** 抽样探测的样本数（0 表示库为空，无从探测）。 */
    ftsProbeSamples: number;
    /** kb_file 表行数。 */
    fileStates: number;
    /** 状态为 ok 但库中已无条目的 source 数（不一致记录）。 */
    orphanFileStates: number;
    /** 分类数。 */
    categories: number;
    /** 数据库文件大小（字节）；文件不存在时为 null。 */
    dbSizeBytes: number | null;
    /** 当前 journal_mode。 */
    journalMode: string;
    /** 数据库文件路径。 */
    dbPath: string;
}
/**
 * 健康检查：不修改任何数据，只读取一致性与容量信息。
 *
 * @param db 已打开的数据库。
 * @param dbPath 数据库文件路径（用于统计大小）。
 */
export declare function checkHealth(db: DatabaseSync, dbPath?: string): KbHealth;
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