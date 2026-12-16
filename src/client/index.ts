/**
 * dsh-knowledge-base — 浏览器半部。
 *
 * 注册两个界面：
 *   1. 会话视图 tab「知识库」（conversation.view）—— 目录浏览与管理；
 *   2. DSH 设置里的「知识库」一节（settings.section）—— 配置面板。
 *
 * 端点由同插件的 host 半部（src/web.ts）在 web 组合中注册，走同源 fetch。
 */

// 客户端插件上下文：官方客户端的写法是直接用 cordis 的 Context（ctx.slots / ctx.locale 由各包合并进来）。
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only：拉入 locale 插件对 Context 的合并（ctx.locale）。
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only：拉入 ui-renderer 对 Context 的合并（ctx.slots）；DSH 0.2.3 起该槽位表属于 /client 子路径。
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only：拉入 ui-settings 对 SlotMap 的声明（settings.section）。
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { KnowledgePanel } from './KnowledgePanel.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'

/** 本插件拥有的字典命名空间与键集合。 */
export type KnowledgeBaseKey = 'view.knowledgeBase' | 'settings.title' | 'settings.description'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'knowledge.base': KnowledgeBaseKey
  }
}

const NS = 'knowledge.base'

export const inject = ['slots', 'locale']

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, {
    zh: {
      'view.knowledgeBase': '知识库',
      'settings.title': '知识库',
      'settings.description': '使用模式、切块、检索、监控目录与存储',
    },
    en: {
      'view.knowledgeBase': 'Knowledge Base',
      'settings.title': 'Knowledge Base',
      'settings.description': 'Mode, chunking, search, watched folders and storage',
    },
  }), 'dsh-knowledge-base: dictionaries')

  const t = (ctx.get('locale') as { bind: (ns: string) => (key: string) => string }).bind(NS)

  // 会话视图 tab：知识库。
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'knowledge-base',
    order: 30,
    locale: NS,
    label: () => t('view.knowledgeBase'),
  }, KnowledgePanel))

  // DSH 设置 → 「知识库」一节。
  // order 50：排在 General(0) / Models 等官方 section 之后，不抢前排。
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'knowledge-base',
    order: 50,
    locale: NS,
    label: () => t('settings.title'),
  }, SettingsPanel))
}
