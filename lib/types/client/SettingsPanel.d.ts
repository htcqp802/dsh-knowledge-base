/**
 * 知识库设置面板 — DSH 设置里的「知识库」一节。
 *
 * 覆盖：使用模式、切块参数、检索条数、兜底分类名、监控目录、同步行为、
 *       数据库路径（含迁移）、索引重建与健康检查。
 *
 * 数据全部走本插件自己的 /api/kb/settings 与 /api/kb/maintenance 端点
 * （不使用 ctx.configForms —— 本插件有两行，Config 命名空间会分叉）。
 *
 * 样式规范：颜色 / 圆角 / 阴影一律用 DSH 主题 token（`--dsw-alias-*` 等），
 * 与 KnowledgePanel 保持一致，light / dark / 跟随系统自动切换。
 */
import { type ReactNode } from 'react';
/**
 * 设置面板主体。
 *
 * 交互模型：所有输入先存草稿，「保存」时一次提交；需重启的字段单独提示。
 */
export declare function SettingsPanel(): ReactNode;
//# sourceMappingURL=SettingsPanel.d.ts.map