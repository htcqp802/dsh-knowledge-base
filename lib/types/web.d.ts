/**
 * dsh-knowledge-base — web 端点插件行（仅 web 组合挂载）。
 *
 * 为知识库管理 UI 提供 HTTP 接口：
 *   POST /api/kb/import          上传文件（base64 JSON）→ 解析切块入库 → 返回条目与建议分类
 *   POST /api/kb/update          修改条目分类/标签
 *   GET  /api/kb/list            列出条目与分类（?category=）
 *   GET  /api/kb/search          检索（?q=&category=）
 *   POST /api/kb/rename-category 分类重命名
 *   POST /api/kb/move-file       文件移动（改分类）
 *   POST /api/kb/rename-file     文件重命名
 *   POST /api/kb/create-category 新建目录（持久化自定义分类）
 *   POST /api/kb/delete-category 删除目录（空目录直接删；非空需 force）
 *   GET  /api/kb/folders         监控目录与文件同步状态（只读）
 *   POST /api/kb/folder-rescan   手动触发监控目录同步
 *   GET  /api/kb/settings        读取生效配置 + 默认值 + 健康概览
 *   POST /api/kb/settings        保存配置（含可选数据库路径迁移）
 *   POST /api/kb/maintenance     维护动作（重建 FTS / 健康检查）
 *
 * 使用模式（见 config.ts）：
 *   - upload（默认）：用户自管内容，所有写端点可用。
 *   - mirror：内容严格映射磁盘、只读；所有写端点返回 409。
 *
 * 注意：本行**不实例化扫描器**。扫描/监听只在 host 工具行（./index.ts）进行，
 * 这里只读 kb_file 表来展示状态，避免两个插件行并发写同一个 SQLite。
 *
 * 端点走本地回环即可（本机 GUI 使用）；如需跨机器访问请由部署方加反代鉴权。
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import { type RawFolderConfig, type RawSyncConfig } from './folders.ts';
export declare const name = "dsh-knowledge-base/web";
export interface Config {
    categories: string[];
    folders: RawFolderConfig[];
    sync: RawSyncConfig;
}
export declare const Config: Schema<Config>;
export declare const inject: string[];
export declare function apply(ctx: Context, config: Config): (() => void) | void;
/** 树节点（目录或文件）。 */
export interface TreeNode {
    /** 显示名（目录名或文件名）。 */
    name: string;
    /** 相对监控根的路径（以 `/` 分隔，空串=根自身）。用于前端稳定 key。 */
    relPath: string;
    /** 节点类型。 */
    type: 'dir' | 'file';
    /** 子节点（目录才有，已排序）。 */
    children?: TreeNode[];
    /** 文件才有：source（label/相对路径），点开内容时按它取条目。 */
    source?: string;
    /** 文件才有：切块数。 */
    chunks?: number;
    /** 文件才有：首块摘要（悬浮提示）。 */
    summary?: string;
    /** 目录才有：其下文件总数（含子目录）。 */
    fileCount?: number;
}
//# sourceMappingURL=web.d.ts.map