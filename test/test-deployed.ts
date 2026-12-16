/**
 * 验证：直接加载「部署到 profile 后的」lib/*.js，确认产物可用且门控生效。
 *
 * 与 test/ 下其它脚本的区别：那些加载 src/*.ts，这个加载 lib/*.js 真实产物，
 * 用来确认「构建 → 部署」这条链没有问题。
 *
 * 本脚本依赖本机 profile 路径。检测不到 profile 时**跳过**（exit 0），
 * 这样换机器 / CI 跑 `npm test` 不会误报失败。
 */
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** 找出本机已部署的插件目录；没有则返回 undefined。 */
function findDeployed(): string | undefined {
  const home = process.env.USERPROFILE ?? process.env.HOME ?? ''
  const profilesRoot = join(home, '.dsh', 'profiles')
  if (!existsSync(profilesRoot)) return undefined
  for (const name of readdirSync(profilesRoot)) {
    const candidate = join(profilesRoot, name, 'node_modules', 'dsh-knowledge-base')
    if (existsSync(join(candidate, 'lib', 'web.js'))) return candidate
  }
  return undefined
}

const deployed = findDeployed()
if (deployed === undefined) {
  console.log('SKIP 未检测到已部署的插件（先运行 node scripts/deploy.mjs）')
  process.exit(0)
}
console.log(`使用已部署副本：${deployed}\n`)

const HOME = mkdtempSync(join(tmpdir(), 'kb-deployed-'))
process.env.DSH_HOME = HOME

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

// 先写 mirror 模式配置，验证门控
mkdirSync(join(HOME, 'knowledge-base'), { recursive: true })
writeFileSync(join(HOME, 'knowledge-base', 'config.json'), JSON.stringify({ mode: 'mirror' }), 'utf8')

console.log('[1] 加载部署后的 web.js')
const web = await import(`file:///${deployed.replaceAll('\\', '/')}/lib/web.js`)
check('模块可加载', typeof web.apply === 'function', typeof web.apply)
check('插件名正确', web.name === 'dsh-knowledge-base/web', web.name)
// webServer 已改为可选依赖（在 apply 里用 ctx.inject 等待）：headless 组合不再需要它也能激活。
check('inject 声明完整', Array.isArray(web.inject) && web.inject.includes('tools') && !web.inject.includes('webServer'), JSON.stringify(web.inject))

console.log('\n[2] 装配并检查端点')
const routes = new Map()
const fakeCtx = {
  tools: { register: () => undefined },
  webServer: { register: (e) => { routes.set(e.path, e.handler) } },
  get: () => undefined,
  effect: (fn) => fn(),
  inject: (_deps, cb) => { cb(fakeCtx); return undefined },
}
web.apply(fakeCtx, { categories: [], folders: [], sync: {} })

check('端点总数 ≥ 15', routes.size >= 15, String(routes.size))
for (const ep of ['/api/kb/settings', '/api/kb/maintenance', '/api/kb/delete-category', '/api/kb/list']) {
  check(`注册了 ${ep}`, routes.has(ep))
}

async function call(path, body = {}, method = 'POST') {
  const h = routes.get(path)
  if (h === undefined) return { status: 0, data: {} }
  const payload = JSON.stringify(body)
  const req = {
    method, url: path,
    on(ev, cb) {
      if (ev === 'data') cb(Buffer.from(payload, 'utf8'))
      if (ev === 'end') cb()
      return this
    },
  }
  return new Promise((resolve) => {
    const res = {
      statusCode: 0,
      writeHead(s) { this.statusCode = s },
      end(t) { resolve({ status: this.statusCode, data: JSON.parse(t) }) },
    }
    void h(req, res)
  })
}

console.log('\n[3] 映射模式门控（真实产物）')
const blocked = await call('/api/kb/import', {})
check('import 被拒 409', blocked.status === 409, String(blocked.status))
check('拒绝体含 mode=mirror', blocked.data.mode === 'mirror', JSON.stringify(blocked.data).slice(0, 100))
check('拒绝体含中文说明', typeof blocked.data.error === 'string' && blocked.data.error.length > 0, String(blocked.data.error).slice(0, 60))

const delBlocked = await call('/api/kb/delete-category', { name: 'x' })
check('delete-category 也被拒 409', delBlocked.status === 409, String(delBlocked.status))

console.log('\n[4] 只读端点与设置端点仍可用')
const listResp = await call('/api/kb/list', {}, 'GET')
check('list 正常 200', listResp.status === 200, String(listResp.status))
const settingsResp = await call('/api/kb/settings', {}, 'GET')
check('settings 正常 200', settingsResp.status === 200, String(settingsResp.status))
check('返回 mode=mirror', settingsResp.data.settings?.mode === 'mirror', JSON.stringify(settingsResp.data.settings?.mode))
check('返回 defaults', settingsResp.data.defaults !== undefined)
check('返回 health', settingsResp.data.health !== undefined)

console.log(`\nRESULT pass=${pass} fail=${fail}`)
try { rmSync(HOME, { recursive: true, force: true }) } catch { /* 忽略 */ }
process.exit(fail === 0 ? 0 : 1)
