/**
 * dsh-knowledge-base — 浏览器半部。
 *
 * 注册两个界面：
 *   1. 会话视图 tab「知识库」（conversation.view）—— 目录浏览与管理；
 *   2. DSH 设置里的「知识库」一节（settings.section）—— 配置面板。
 *
 * 端点由同插件的 host 半部（src/web.ts）在 web 组合中注册，走同源 fetch。
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
/** 本插件拥有的字典命名空间与键集合。 */
export type KnowledgeBaseKey = 'view.knowledgeBase' | 'settings.title' | 'settings.description';
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        'knowledge.base': KnowledgeBaseKey;
    }
}
export declare const inject: string[];
export declare function apply(ctx: ClientContext): void;
//# sourceMappingURL=index.d.ts.map