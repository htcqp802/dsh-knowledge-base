/**
 * dsh-knowledge-base — 通用知识库插件（host 半部，工具面）。
 *
 * 工具：
 *   kb_query         关键词检索（可按分类过滤）
 *   kb_import        导入单个本机文件（md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf）→ 切块入库
 *   kb_list          列出条目（可按分类过滤）
 *   kb_update        修改条目分类/标签
 *   kb_delete        删除条目
 *   kb_folder_sync   手动触发监控目录同步（全量或指定目录）
 *   kb_folder_status 查看监控目录与文件同步状态
 *
 * 文件夹知识库（本版本新增）：
 *   配置 config.folders 指定监控目录 → 插件启动时扫描、fs.watch 实时监听、
 *   定时兜底重扫；文件变动自动替换条目，文件删除自动清理。
 *   分类由子目录结构推导（子目录 = 分类，根文件归入以文件夹名命名的分类）。
 *
 * 扫描器只在**本插件行**实例化（这一步在所有 profile 都存在），
 * web 端点行只读数据库状态，不参与扫描——避免两个插件行并发写同一个 SQLite。
 *
 * web 端点见 ./web.ts（另一插件行，仅 web 组合挂载）。
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import { type RawFolderConfig, type RawSyncConfig } from './folders.ts';
export declare const name = "dsh-knowledge-base";
export interface Config {
    /** 知识库分类体系（单值归档维度），可增删。 */
    categories: string[];
    /** 监控目录：把整个文件夹接进知识库，自动扫描与同步。 */
    folders: RawFolderConfig[];
    /** 同步行为。 */
    sync: RawSyncConfig;
}
export declare const Config: Schema<Config>;
export declare const inject: string[];
export declare function apply(ctx: Context, config: Config): (() => void) | void;
//# sourceMappingURL=index.d.ts.map