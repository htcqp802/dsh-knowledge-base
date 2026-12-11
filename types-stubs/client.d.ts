/**
 * 编译期类型桩（仅在缺少官方包环境时使用）。
 *
 * 这些包在 app.asar 内**不存在**，因为它们只是编译期类型载体：
 *   - @deepseek-ai/dsh-client-ui-slots      声明 SlotMap / LocaleNamespaceMap 的模块增强
 *   - @deepseek-ai/dsh-client-runtime       客户端插件上下文类型
 *   - @deepseek-ai/dsh-client-web           客户端 Web 组合的类型
 *   - @deepseek-ai/dsh-client-ui-primitives UI 基础组件（本插件不使用，仅防误引用报错）
 *
 * 插件运行时并不需要它们（打包时一律 external），所以用最小声明替代即可。
 * 若你的环境能提供真实包（如官方 monorepo checkout），真实的同名模块声明会优先生效。
 */

declare module '@deepseek-ai/dsh-client-runtime/client' {
  /** 客户端插件上下文：本插件用到的槽位与本地化能力。 */
  export interface ClientContext {
    slots: {
      inject(ownerKey: string, callback: () => void): void
      register(entry: Record<string, unknown>, component: unknown): void
    }
    locale: {
      register(ns: string, dictionaries: Record<string, Record<string, string>>): void
      bind(ns: string): (key: string) => string
    }
    effect(callback: () => void, label?: string): void
    get(name: string): unknown
  }
}

declare module '@deepseek-ai/dsh-client-locale/client' {
  // 模块增强载体：真实包在此合并 ctx.locale 的类型。
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  /** 本地化命名空间 → 键集合的映射，由各插件通过模块增强补充。 */
  export interface LocaleNamespaceMap {
    [namespace: string]: string
  }
}

declare module '@deepseek-ai/dsh-client-web' {
  // 客户端 Web 组合的类型载体。
}
