/**
 * 验证：web 端点注册的幂等性（插件热重载 / 原地更新时的重复注册）。
 *
 * 复现的真实故障（dsh 0.3.0 桌面端，2026-12-18）：
 *   插件「原地更新」时宿主先挂新实例、后撤旧实例 → 同一路径被注册两次 →
 *   @deepseek-ai/dsh-host-webserver 抛 `webserver: duplicate exact route "/api/kb/import"`
 *   → 整行 activation 失败，连带把那次安装/更新事务一起打断。
 *
 * 这里用假 webServer 复刻宿主语义（重复即抛、撤销按 path 删除），检查几种顺序
 * 都不会抛错，且端点最终总有人负责。
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'kb-reload-'))
process.env.DSH_HOME = HOME

const F = new URL('../src/', import.meta.url).href

let pass = 0
let fail = 0
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    pass++
    console.log(`  OK   ${name}`)
  } else {
    fail++
    console.log(`  FAIL ${name} ${detail}`)
  }
}

interface RouteLike {
  kind: string
  path: string
  handler: unknown
}

/** 复刻 dsh-host-webserver 的关键语义：重复（kind,path）抛错，撤销器按 path 删除。 */
class FakeWebServer {
  routes = new Map<string, RouteLike>()
  /** 由「别的插件」占着、本插件注册必然失败的路径。 */
  foreign = new Set<string>()

  register(route: RouteLike): () => void {
    if (this.routes.has(route.path) || this.foreign.has(route.path)) {
      throw new Error(`webserver: duplicate ${route.kind} route "${route.path}"`)
    }
    this.routes.set(route.path, route)
    return () => { this.routes.delete(route.path) }
  }
}

type MockCtx = Record<string, unknown>
type Plugin = { apply: (ctx: never, config: never) => void }

/**
 * 装配一次插件行，返回它的 dispose（模拟 cordis 的作用域回收）。
 *
 * `effect(fn)` 立刻执行 fn 并收集返回的撤销器——与 cordis 在依赖就绪时的行为一致。
 */
function mount(webServer: FakeWebServer, plugin: Plugin, label: string): () => void {
  const disposers: Array<() => void> = []
  const ctx: MockCtx = {
    tools: { register: () => undefined },
    webServer,
    get: () => undefined,
    effect: (fn: () => unknown) => {
      const disposer = fn()
      if (typeof disposer === 'function') disposers.push(disposer as () => void)
      return disposer
    },
    inject: (_deps: unknown, cb: (c: MockCtx) => void) => { cb(ctx) },
  }
  plugin.apply(ctx as never, { categories: [], folders: [], sync: {} } as never)
  return () => {
    // 与 cordis 一致：按注册的相反顺序回收。
    while (disposers.length > 0) disposers.pop()!()
    console.log(`  -- dispose ${label}`)
  }
}

const web: Plugin = await import(F + 'web.ts')

console.log('[1] 首次装配：全部端点注册成功')
const host = new FakeWebServer()
const disposeA = mount(host, web, 'A')
const baseline = host.routes.size
const routeByA = host.routes.get('/api/kb/list')
check('注册了多个端点', baseline >= 15, `size=${baseline}`)
check('含 /api/kb/import', host.routes.has('/api/kb/import'))
check('含 /api/kb/settings', host.routes.has('/api/kb/settings'))

console.log('\n[2] 新实例先挂、旧实例后撤（宿主热重载的真实顺序）')
let threw2 = false
let disposeB: () => void = () => undefined
try {
  disposeB = mount(host, web, 'B')
} catch {
  threw2 = true
}
check('重复装配不抛 duplicate 路由错误', !threw2)
check('端点数量不翻倍', host.routes.size === baseline, `${host.routes.size} vs ${baseline}`)
check('路由归新实例所有', host.routes.get('/api/kb/list') !== routeByA)
const routeByB = host.routes.get('/api/kb/list')

console.log('\n[3] 旧实例的延迟释放不能拆掉新实例的路由')
disposeA()
check('旧实例释放后端点仍在', host.routes.size === baseline, `${host.routes.size} vs ${baseline}`)
check('仍是新实例的 handler', host.routes.get('/api/kb/list') === routeByB)

console.log('\n[4] 新实例被丢弃、旧实例存活 → 路由挂回旧实例')
const host4 = new FakeWebServer()
const disposeAlive = mount(host4, web, 'alive')
const routeAlive = host4.routes.get('/api/kb/list')
const disposeDiscarded = mount(host4, web, 'discarded')
check('接管后是新实例的 handler', host4.routes.get('/api/kb/list') !== routeAlive)
disposeDiscarded()
check('丢弃新实例后端点没丢', host4.routes.has('/api/kb/list'))
check('handler 挂回旧实例', host4.routes.get('/api/kb/list') === routeAlive)
disposeAlive()
check('旧实例也释放后端点清空', host4.routes.size === 0, `size=${host4.routes.size}`)

console.log('\n[5] 路径被别的插件占用：跳过该端点而不是让整行失败')
const host5 = new FakeWebServer()
host5.foreign.add('/api/kb/import')
let threw5 = false
try {
  mount(host5, web, 'contended')
} catch {
  threw5 = true
}
check('不抛错', !threw5)
check('其它端点照常注册', host5.routes.size >= baseline - 1 && host5.routes.has('/api/kb/list'), `size=${host5.routes.size}`)
check('被占用的端点不注册', !host5.routes.has('/api/kb/import'))

console.log('\n[6] 模块被重新求值（两份代码实例）仍共用同一张租约表')
const host6 = new FakeWebServer()
const disposeX = mount(host6, web, 'X')
// 带 query 的动态 import = 新的模块实例；只有挂在服务对象上的 Symbol.for 表能跨实例共享。
const webCopy: Plugin = await import(F + 'web.ts?copy=1')
const size6 = host6.routes.size
let threw6 = false
try {
  mount(host6, webCopy, 'Y')
} catch {
  threw6 = true
}
check('跨模块实例也不抛重复路由', !threw6)
check('端点数量不翻倍', host6.routes.size === size6, `${host6.routes.size} vs ${size6}`)
disposeX()
check('旧模块实例释放后端点仍在', host6.routes.size === size6, `${host6.routes.size}`)

// 最终彻底的卸载（所有实例都走 [2]/[4] 的顺序）不在这里断言，见 [4]。

console.log(`\nRESULT pass=${pass} fail=${fail}`)
process.exit(fail === 0 ? 0 : 1)