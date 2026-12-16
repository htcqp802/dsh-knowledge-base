/**
 * 验证：目录级联删除（直接调真实 kb.ts）+ web 端点层（模式门控、force、settings、maintenance）。
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'kb-del-'))
process.env.DSH_HOME = HOME

const F = new URL('../src/', import.meta.url).href
const kb = await import(F + 'kb.ts')
const cfg = await import(F + 'config.ts')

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

// ── 一、kb 层：级联删除 ────────────────────────────────────────────────
console.log('[1] kb.deleteCategory 三态')
const db = kb.openKb()

function addEntry(category: string, name: string, source: string | null): void {
  kb.upsertEntry(db, { category, name, summary: '', payload: '内容', tags: [], ...(source === null ? {} : { source }) })
}
function addFileState(source: string, rootLabel: string): void {
  kb.upsertFileState(db, { source, rootLabel, relPath: source, mtimeMs: 1, size: 10, status: 'ok', message: null, chunks: 1 })
}
function setCustom(list: string[]): void {
  db.prepare("INSERT INTO meta (key, value) VALUES ('custom_categories', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(list))
}
function count(sql: string, ...args: Array<string | number>): number {
  return (db.prepare(sql).get(...args) as { n: number }).n
}

// 空自定义目录
setCustom(['空目录A'])
const r1 = kb.deleteCategory(db, '空目录A', false)
check('空目录 → deleted', r1.status === 'deleted', JSON.stringify(r1))
check('空目录 entries=0', r1.status === 'deleted' && r1.entries === 0)
check('自定义列表已移除', !kb.getCustomCategories(db).includes('空目录A'))

// 不存在
check('不存在 → not-found', kb.deleteCategory(db, '根本没这目录', false).status === 'not-found')

// 非空、无 force
addEntry('产品手册', '手册A · 一', '产品手册/a.md')
addEntry('产品手册', '手册A · 二', '产品手册/a.md')
addEntry('产品手册', '手册B · 一', '产品手册/b.md')
addFileState('产品手册/a.md', '我的文档')
const r3 = kb.deleteCategory(db, '产品手册', false)
check('非空无 force → needs-confirm', r3.status === 'needs-confirm', JSON.stringify(r3))
check('entries=3', r3.status === 'needs-confirm' && r3.entries === 3)
check('files=2', r3.status === 'needs-confirm' && r3.files === 2)
check('monitoredFiles=1', r3.status === 'needs-confirm' && r3.monitoredFiles === 1, JSON.stringify(r3))
check('拒绝时未删数据', count('SELECT COUNT(*) AS n FROM kb WHERE category = ?', '产品手册') === 3)

// force
const r4 = kb.deleteCategory(db, '产品手册', true)
check('force → deleted', r4.status === 'deleted', JSON.stringify(r4))
check('entries=3', r4.status === 'deleted' && r4.entries === 3)
check('kb 已清空该分类', count('SELECT COUNT(*) AS n FROM kb WHERE category = ?', '产品手册') === 0)
check('kb_file 连带清理', count('SELECT COUNT(*) AS n FROM kb_file WHERE source = ?', '产品手册/a.md') === 0)
check('FTS 无残留', kb.searchKb(db, { query: '手册B' }).length === 0)

// 手工导入（无 root_label）
addEntry('手工目录', '手工 · 一', 'manual.md')
addFileState('manual.md', '')
const r5 = kb.deleteCategory(db, '手工目录', false)
check('手工来源 monitoredFiles=0', r5.status === 'needs-confirm' && r5.monitoredFiles === 0, JSON.stringify(r5))

// 删除后检索为空
addEntry('待删类', '唯一关键词甲乙丙', 'del.md')
check('删除前可检索', kb.searchKb(db, { query: '关键词甲乙丙' }).length === 1)
kb.deleteCategory(db, '待删类', true)
check('删除后检索为空', kb.searchKb(db, { query: '关键词甲乙丙' }).length === 0)

// ── 二、维护函数 ──────────────────────────────────────────────────────
console.log('\n[2] rebuildFts / checkHealth')
addEntry('维护测试', 'a · 一', 'a.md')
addEntry('维护测试', 'b · 一', 'b.md')
const beforeHealth = kb.checkHealth(db, kb.kbPath())
check('健康检查返回条目数', beforeHealth.entries >= 2, String(beforeHealth.entries))
check('FTS 一致', beforeHealth.ftsConsistent === true, JSON.stringify({ e: beforeHealth.entries, f: beforeHealth.ftsRows }))
// 故意破坏 FTS：删掉内部索引不动数据（COUNT 看不出，靠 MATCH 探测）
db.exec("INSERT INTO kb_fts(kb_fts) VALUES ('delete-all')")
check('破坏后不一致（MATCH 探测生效）', kb.checkHealth(db).ftsConsistent === false)
const rebuilt = kb.rebuildFts(db)
check('rebuildFts 返回行数', rebuilt === beforeHealth.entries, `${rebuilt} vs ${beforeHealth.entries}`)
check('重建后一致', kb.checkHealth(db).ftsConsistent === true)
// 注意：FTS 索引的是 name/summary/payload/tags，不含 category。
// 「维护测试」是分类名而非条目名，搜不到属正确行为；这里搜真实条目名验证索引可用。
check('重建后检索恢复', kb.searchKb(db, { query: 'a · 一' }).length > 0, String(kb.searchKb(db, { query: 'a · 一' }).length))

// 孤儿记录检测
kb.upsertFileState(db, { source: 'ghost.md', rootLabel: 'T', relPath: 'ghost.md', mtimeMs: 1, size: 1, status: 'ok', message: null, chunks: 1 })
check('孤儿 kb_file 被检出', kb.checkHealth(db).orphanFileStates >= 1, String(kb.checkHealth(db).orphanFileStates))
db.close()

// ── 三、端点层：模式门控 ──────────────────────────────────────────────
console.log('\n[3] web 端点：映射模式门控')
rmSync(join(HOME, 'knowledge-base', 'kb.sqlite'), { force: true })
writeFileSync(cfg.settingsFilePath(), JSON.stringify({ mode: 'mirror' }), 'utf8')

const web = await import(F + 'web.ts')
const routes = new Map<string, (req: unknown, res: unknown) => unknown>()
const fakeCtx = {
  tools: { register: () => undefined },
  webServer: { register: (e: { path: string; handler: (q: unknown, s: unknown) => unknown }) => { routes.set(e.path, e.handler) } },
  get: () => undefined,
  effect: (fn: () => (() => void) | void) => fn(),
  inject: (_deps: unknown, cb: (ctx: unknown) => void) => cb(fakeCtx),
}
web.apply(fakeCtx as never, { categories: [], folders: [], sync: {} })

async function call(path: string, body: unknown = {}, method = 'POST') {
  const h = routes.get(path)
  if (h === undefined) return { status: 0, data: { error: 'not found' } }
  const payload = JSON.stringify(body)
  const req = {
    method,
    url: path,
    on(ev: string, cb: (arg?: unknown) => void) {
      if (ev === 'data') cb(Buffer.from(payload, 'utf8'))
      if (ev === 'end') cb()
      return this
    },
  }
  return new Promise<{ status: number; data: Record<string, unknown> }>((resolve) => {
    const res = {
      statusCode: 0,
      writeHead(s: number) { this.statusCode = s },
      end(t: string) { resolve({ status: this.statusCode, data: JSON.parse(t) as Record<string, unknown> }) },
    }
    void h(req as never, res as never)
  })
}

const WRITE = [
  '/api/kb/import', '/api/kb/update', '/api/kb/delete-entry', '/api/kb/delete-file',
  '/api/kb/delete-category', '/api/kb/create-category', '/api/kb/rename-category',
  '/api/kb/rename-file', '/api/kb/move-file', '/api/kb/classify',
]
let allBlocked = true
for (const ep of WRITE) {
  const r = await call(ep, {})
  if (r.status !== 409) {
    allBlocked = false
    console.log(`   ${ep} → ${r.status}（应为 409）`)
  }
}
check('映射模式下 10 个写端点全部 409', allBlocked)

const listInMirror = await call('/api/kb/list', {}, 'GET')
check('映射模式下只读端点正常', listInMirror.status === 200, String(listInMirror.status))
const setInMirror = await call('/api/kb/settings', {}, 'GET')
check('映射模式下可读配置', setInMirror.status === 200 && (setInMirror.data.settings as Record<string, unknown>)?.mode === 'mirror')

// ── 四、上传模式：端点放开 + force + settings + maintenance ────────────
console.log('\n[4] web 端点：上传模式行为')
// 上一个 web.apply 仍持有 mirror 模式的数据库句柄，不能删它的目录。
// 换一个独立 home，互不干扰。
const HOME2 = mkdtempSync(join(tmpdir(), 'kb-del2-'))
process.env.DSH_HOME = HOME2
const web2Routes = new Map<string, (req: unknown, res: unknown) => unknown>()
const web2 = await import(F + 'web.ts')
const fakeCtx2 = {
  tools: { register: () => undefined },
  webServer: { register: (e: { path: string; handler: (q: unknown, s: unknown) => unknown }) => { web2Routes.set(e.path, e.handler) } },
  get: () => undefined,
  effect: (fn: () => (() => void) | void) => fn(),
  inject: (_deps: unknown, cb: (ctx: unknown) => void) => cb(fakeCtx2),
}
web2.apply(fakeCtx2 as never, { categories: [], folders: [], sync: {} })

async function call2(path: string, body: unknown = {}, method = 'POST') {
  const h = web2Routes.get(path)
  if (h === undefined) return { status: 0, data: { error: 'not found' } }
  const payload = JSON.stringify(body)
  const req = {
    method, url: path,
    on(ev: string, cb: (arg?: unknown) => void) {
      if (ev === 'data') cb(Buffer.from(payload, 'utf8'))
      if (ev === 'end') cb()
      return this
    },
  }
  return new Promise<{ status: number; data: Record<string, unknown> }>((resolve) => {
    const res = {
      statusCode: 0,
      writeHead(s: number) { this.statusCode = s },
      end(t: string) { resolve({ status: this.statusCode, data: JSON.parse(t) as Record<string, unknown> }) },
    }
    void h(req as never, res as never)
  })
}

const created = await call2('/api/kb/create-category', { name: '测试目录' })
check('上传模式可新建目录', created.status === 200, JSON.stringify(created.data))

const delEmpty = await call2('/api/kb/delete-category', { name: '测试目录' })
check('空目录直接删除 200', delEmpty.status === 200, JSON.stringify(delEmpty.data))
check('返回 entries=0', delEmpty.data.entries === 0)

const notExist = await call2('/api/kb/delete-category', { name: '不存在目录' })
check('不存在目录 404', notExist.status === 404, String(notExist.status))

// 造非空目录 → 409 → force → 200
const imp1 = await call2('/api/kb/import', {
  name: '文档甲.md',
  contentBase64: Buffer.from('# 甲\n\n内容内容内容内容\n', 'utf8').toString('base64'),
  category: '甲目录',
})
check('上传模式可导入', imp1.status === 200, JSON.stringify(imp1.data).slice(0, 120))

const del1 = await call2('/api/kb/delete-category', { name: '甲目录' })
check('非空目录无 force → 409', del1.status === 409, String(del1.status))
check('409 带 needsConfirm', del1.data.needsConfirm === true, JSON.stringify(del1.data))
check('409 带条目计数', typeof del1.data.entries === 'number' && (del1.data.entries as number) > 0, String(del1.data.entries))

const del2 = await call2('/api/kb/delete-category', { name: '甲目录', force: true })
check('force 后 200 删除成功', del2.status === 200, JSON.stringify(del2.data).slice(0, 120))

console.log('\n[5] web 端点：settings 与 maintenance')
const got = await call2('/api/kb/settings', {}, 'GET')
check('GET settings 200', got.status === 200)
check('返回 defaults', got.data.defaults !== undefined)
check('返回 limits', got.data.limits !== undefined)
check('返回 health', got.data.health !== undefined)
check('返回 settingsFile', typeof got.data.settingsFile === 'string')

const bad = await call2('/api/kb/settings', { settings: { chunkMax: 1 } }, 'POST')
check('越界配置 400', bad.status === 400, String(bad.status))
check('400 带 errors 数组', Array.isArray(bad.data.errors))

const okSave = await call2('/api/kb/settings', { settings: { chunkMax: 1500, searchLimit: 30 } }, 'POST')
check('合法配置保存 200', okSave.status === 200, JSON.stringify(okSave.data).slice(0, 120))
check('保存后 chunkMax=1500', (okSave.data.settings as Record<string, unknown>)?.chunkMax === 1500)

const mirrorSave = await call2('/api/kb/settings', { settings: { mode: 'mirror' } }, 'POST')
check('改 mode 提示需重启', mirrorSave.data.restartRequired === true, JSON.stringify(mirrorSave.data.restartFields))

const healthAction = await call2('/api/kb/maintenance', { action: 'health-check' })
check('health-check 200', healthAction.status === 200)
const rebuildAction = await call2('/api/kb/maintenance', { action: 'rebuild-fts' })
check('rebuild-fts 200', rebuildAction.status === 200)
const badAction = await call2('/api/kb/maintenance', { action: 'nope' })
check('未知 action 400', badAction.status === 400)

console.log(`\nRESULT pass=${pass} fail=${fail}`)
// Windows 上 SQLite 句柄释放有延迟，清理失败不影响结论。
for (const dir of [HOME, HOME2]) {
  try { rmSync(dir, { recursive: true, force: true }) } catch { /* 忽略 */ }
}
process.exit(fail === 0 ? 0 : 1)
