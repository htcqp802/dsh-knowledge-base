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
import type { DatabaseSync } from 'node:sqlite';
import { type FolderSpec, type SyncSpec, type ScannedFile } from './folders.ts';
/** 一轮同步的结果统计。 */
export interface SyncSummary {
    /** 本次扫描看到的总文件数。 */
    scanned: number;
    /** 新增入库的文件数。 */
    added: number;
    /** 内容有变化、已替换的文件数。 */
    updated: number;
    /** 未变化、跳过的文件数。 */
    unchanged: number;
    /** 主动跳过的文件数（不支持的类型/超限/空文件）。 */
    skipped: number;
    /** 解析失败的文件数。 */
    failed: number;
    /** 因磁盘上已消失而被清理的文件数。 */
    removed: number;
    /** 本轮耗时（毫秒）。 */
    elapsedMs: number;
    /** 详细问题列表（限条数，避免返回体过大）。 */
    problems: Array<{
        source: string;
        status: string;
        message: string;
    }>;
}
export interface ScannerOptions {
    db: DatabaseSync;
    folders: FolderSpec[];
    sync: SyncSpec;
    /** 日志输出（默认走 console）。 */
    logger?: (message: string) => void;
}
/**
 * 扫描器：持有配置与数据库句柄，对外暴露 start / stop / syncAll / syncFile。
 */
export declare class FolderScanner {
    #private;
    constructor(options: ScannerOptions);
    /** 启动：延后跑首轮扫描 + 注册监听 + 定时兜底。 */
    start(): void;
    /** 停止：释放监听与定时器。 */
    stop(): void;
    /**
     * 全量同步：扫描所有监控目录，按 mtime/size 增量更新，最后清理已消失的文件。
     */
    syncAll(options?: {
        reason?: string;
    }): Promise<SyncSummary>;
    /**
     * 定向同步单个文件（监听触发时用）。
     * 文件已不存在 → 删除其条目；存在 → 按需重新解析。
     */
    syncFile(file: ScannedFile): Promise<'added' | 'updated' | 'failed' | 'unchanged'>;
}
/** 供上层检查 Python 环境（用于工具/端点的诊断信息）。 */
export declare function pythonAvailable(pythonPath?: string): Promise<boolean>;
//# sourceMappingURL=scanner.d.ts.map