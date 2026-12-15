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
/** 单个监控目录（归一化后）。 */
export interface FolderSpec {
    /** 用户配置的原始路径（已 resolve 为绝对路径）。 */
    path: string;
    /** 显示名与根级分类名；默认取目录名。 */
    label: string;
    /** 子目录取前几级拼成分类（默认 1）。 */
    categoryDepth: number;
    /** 是否递归子目录（默认 true）。 */
    recursive: boolean;
    /** 忽略的目录名/文件名或 glob（默认见 DEFAULT_IGNORE）。 */
    ignore: string[];
}
/** 同步行为配置（归一化后）。 */
export interface SyncSpec {
    /** 是否启用实时监听（默认 true）。 */
    watch: boolean;
    /** 定时全量重扫间隔（分钟，0 = 关闭）。 */
    rescanMinutes: number;
    /** 单文件大小上限（MB，超过则跳过）。 */
    maxFileMB: number;
    /** 单次扫描文件数上限（防止误配大目录导致卡死）。 */
    maxFiles: number;
    /** Python 解释器路径（空 = 自动探测）。 */
    pythonPath: string;
}
/** 支持解析的扩展名（小写，含点）。 */
export declare const SUPPORTED_EXTENSIONS: Set<string>;
/** 遍历得到的一个候选文件。 */
export interface ScannedFile {
    /** 磁盘绝对路径。 */
    absPath: string;
    /** 知识库 source 值：`label/相对路径`（统一用 `/` 分隔）。 */
    source: string;
    /** 相对监控根目录的路径（`/` 分隔）。 */
    relPath: string;
    /** 所属监控目录的 label。 */
    rootLabel: string;
    /** 推导出的默认分类。 */
    category: string;
    /** 修改时间（毫秒）。 */
    mtimeMs: number;
    /** 文件大小（字节）。 */
    size: number;
    /** 扩展名（小写，含点）。 */
    ext: string;
}
/** 遍历结果。 */
export interface ScanResult {
    files: ScannedFile[];
    /** 因超过 maxFiles 或大小限制被跳过的条目。 */
    skipped: Array<{
        path: string;
        reason: string;
    }>;
    /** 遍历中遇到的错误（目录不可读等）。 */
    errors: Array<{
        path: string;
        reason: string;
    }>;
    /** 是否因上限截断。 */
    truncated: boolean;
}
/** 原始配置形态（与 cordis 配置对应，全部可选）。 */
export interface RawFolderConfig {
    path: string;
    label?: string;
    categoryDepth?: number;
    recursive?: boolean;
    ignore?: string[];
}
export interface RawSyncConfig {
    watch?: boolean;
    rescanMinutes?: number;
    maxFileMB?: number;
    maxFiles?: number;
    pythonPath?: string;
}
/**
 * 归一化目录配置。
 *
 * - 相对路径按 `baseDir` 解析为绝对路径（便于用户在配置里写相对路径）；
 * - label 缺省取目录名，重名时追加序号避免分类冲突；
 * - 不存在的目录不丢弃，保留在结果中由上层报告（用户可以稍后创建目录）。
 */
export declare function normalizeFolders(raw: ReadonlyArray<RawFolderConfig | string> | undefined, baseDir?: string): FolderSpec[];
/** 归一化同步配置。 */
export declare function normalizeSync(raw: RawSyncConfig | undefined): SyncSpec;
/**
 * 判断某个名字是否应被忽略。
 * 支持三种写法：完整名字（`node_modules`）、前缀（`~$`，Office 临时文件）、通配（`*.tmp`）。
 */
export declare function isIgnored(name: string, ignore: readonly string[]): boolean;
/**
 * 由相对路径推导知识库分类。
 *
 * @param relPath  相对监控根目录的路径（`/` 或 `\` 分隔均可）
 * @param label    监控目录的显示名（根级文件用）
 * @param depth    取前几级子目录作为分类
 */
export declare function deriveCategory(relPath: string, label: string, depth: number): string;
/**
 * 遍历全部监控目录，产出待同步文件清单。
 *
 * 不读取文件内容（只 stat），因此大目录也很快；内容解析由上层按需进行。
 * 任何单个文件的失败都只记入 errors，不中断整批。
 */
export declare function scanFolders(specs: readonly FolderSpec[], sync: SyncSpec): ScanResult;
//# sourceMappingURL=folders.d.ts.map