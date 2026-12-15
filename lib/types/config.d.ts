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
/** 使用模式。 */
export type KbMode = 'upload' | 'mirror';
/** 监控目录配置（与 folders.ts 的 RawFolderConfig 对应，此处避免循环依赖只做结构兼容）。 */
export interface KbFolderSetting {
    path: string;
    label?: string;
    categoryDepth?: number;
    recursive?: boolean;
    ignore?: string[];
}
/** 同步行为配置（与 folders.ts 的 RawSyncConfig 对应）。 */
export interface KbSyncSetting {
    watch?: boolean;
    rescanMinutes?: number;
    maxFileMB?: number;
    maxFiles?: number;
    pythonPath?: string;
}
/** 知识库的完整可调配置。 */
export interface KbSettings {
    /**
     * 使用模式：
     *   - `upload`（默认）：用户自行上传与整理，内容可自由编辑，不启动目录扫描。
     *   - `mirror`：严格映射磁盘目录，内容只读，由扫描器自动同步。
     */
    mode: KbMode;
    /** 单块最大字符数（超出硬切）。 */
    chunkMax: number;
    /** 最小块字符数（小于它的相邻块会被合并）。 */
    minChunk: number;
    /** 关键词检索返回条数上限。 */
    searchLimit: number;
    /** 列表（listEntries）返回条数上限。 */
    listLimit: number;
    /** 未指定分类时的兜底分类名。 */
    defaultCategory: string;
    /** 数据库文件绝对路径；空字符串 = 默认 $DSH_HOME/knowledge-base/kb.sqlite。 */
    dbPath: string;
    /** 监控目录（仅 mirror 模式生效）。 */
    folders: KbFolderSetting[];
    /** 同步行为（仅 mirror 模式生效）。 */
    sync: KbSyncSetting;
}
/** 各字段的取值范围（供校验与 UI 复用）。 */
export declare const SETTINGS_LIMITS: {
    readonly chunkMax: {
        readonly min: 200;
        readonly max: 20000;
    };
    readonly minChunk: {
        readonly min: 0;
        readonly max: 20000;
    };
    readonly searchLimit: {
        readonly min: 1;
        readonly max: 500;
    };
    readonly listLimit: {
        readonly min: 1;
        readonly max: 10000;
    };
    readonly defaultCategoryMaxLength: 100;
};
/** 默认配置。 */
export declare const SETTINGS_DEFAULTS: KbSettings;
/** 需要重启才生效的字段（供 UI 生成横幅）。 */
export declare const RESTART_FIELDS: readonly ["mode", "folders", "sync", "dbPath"];
/** 知识库根目录（数据与配置的默认位置）。 */
export declare function kbHome(): string;
/** 共享配置文件路径。 */
export declare function settingsFilePath(): string;
/**
 * 把任意原始值规范化为合法配置。
 * 越界值夹取而非报错：配置文件可能被手工编辑，插件不应因此不可用。
 */
export declare function normalizeSettings(raw: unknown, baseline?: Partial<KbSettings>): KbSettings;
/** 模式规范化：非法值一律回落 upload（默认模式）。 */
export declare function normalizeMode(value: unknown): KbMode;
/**
 * 读取当前生效配置。
 *
 * @param baseline 来自 cordis Config 的基础层值（可选）。仅在 config.json 缺失或损坏时生效。
 * @returns 生效配置（已规范化）。
 */
export declare function getSettings(baseline?: Partial<KbSettings>): KbSettings;
/**
 * 更新配置（合并写入）。
 *
 * @param patch 要修改的字段。
 * @param baseline 基础层值（用于填充未提供的字段）。
 * @returns 保存后的完整生效配置。
 */
export declare function updateSettings(patch: Partial<KbSettings>, baseline?: Partial<KbSettings>): KbSettings;
/**
 * 校验一批配置补丁，返回错误信息列表（空数组表示合法）。
 * 与 normalizeSettings 的区别：这里做严格校验并报错，供 HTTP 端点返回 400 用。
 */
export declare function validateSettingsPatch(patch: Record<string, unknown>): string[];
//# sourceMappingURL=config.d.ts.map