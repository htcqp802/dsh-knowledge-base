/**
 * 验证：index.ts 装配 + 模式对扫描器与工具的影响。
 */
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const F = new URL('../src/', import.meta.url).href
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

interface ToolLike {
  execute: (a: Record<string, unknown>) => Promise<string>
}

/** 用指定的 home 与配置装配一次插件，收集工具。 */
async function mount(settings: Record<string, unknown>): Promise<{
  tools: Map<string, ToolLike>
  dispose: () => void
  home: string
  tree: string
}> {
  const home = mkdtempSync(join(tmpdir(), 'kb-idx-'))
  process.env.DSH_HOME = home
  const tree = join(home, 'tree')
  mkdirSync(join(tree, '技术'), { recursive: true })
  writeFileSync(join(tree, '技术', '规范.md'), '# 变压器规范\n\n绝缘电阻不低于一千兆欧。\n', 'utf8')

  // 先写配置（含 mode 与 folders），再 apply。
  mkdirSync(join(home, 'knowledge-base'), { recursive: true })
  writeFileSync(cfg.settingsFilePath(), JSON.stringify({
    ...settings,
    folders: [{ path: tree, label: '测试目录' }],
    sync: { watch: false, rescanMinutes: 0 },
  }), 'utf8')

  const tools = new Map<string, ToolLike>()
  const plugin = await import(F + 'index.ts')
  const dispose = plugin.apply({
    tools: { register: (t: { name: string }) => { tools.set(t.name, t) } },
    get: () => undefined,
  } as never, { categories: [], folders: [], sync: {} })
  return { tools, dispose: dispose as () => void, home, tree }
}

console.log('[1] 上传模式装配')
const up = await mount({ mode: 'upload' })
check('注册了 7 个工具', up.tools.size === 7, [...up.tools.keys()].join(','))
check('含 kb_folder_sync', up.tools.has('kb_folder_sync'))
check('含 kb_folder_status', up.tools.has('kb_folder_status'))

await new Promise((r) => setTimeout(r, 400))
const listUp = JSON.parse(await up.tools.get('kb_list')!.execute({}))
check('上传模式未扫描文件（应为 0）', listUp.matched === 0, `matched=${listUp.matched}`)

const statusUp = JSON.parse(await up.tools.get('kb_folder_status')!.execute({}))
check('kb_folder_status 标注 upload', statusUp.mode === 'upload', JSON.stringify(statusUp.mode))
check('上传模式有说明文案', typeof statusUp.modeNote === 'string' && statusUp.modeNote.includes('上传模式'))

const syncUp = JSON.parse(await up.tools.get('kb_folder_sync')!.execute({}))
check('上传模式 kb_folder_sync 不报错而是说明', syncUp.mode === 'upload' && typeof syncUp.note === 'string', JSON.stringify(syncUp).slice(0, 120))

const imported = JSON.parse(await up.tools.get('kb_import')!.execute({ path: join(up.tree, '技术', '规范.md') }))
check('上传模式可导入', imported.imported > 0, JSON.stringify(imported).slice(0, 100))
check('导入用了配置的兜底分类', imported.category === '未分类', imported.category)
up.dispose()

console.log('\n[2] 映射模式装配')
const mir = await mount({ mode: 'mirror' })
check('注册了 7 个工具', mir.tools.size === 7)
await new Promise((r) => setTimeout(r, 900))

const listMir = JSON.parse(await mir.tools.get('kb_list')!.execute({}))
check('映射模式启动扫描已入库', listMir.matched > 0, `matched=${listMir.matched}`)
check('分类来自目录推导', listMir.rows.some((r: { category: string }) => r.category === '技术'), JSON.stringify(listMir.rows.map((r: { category: string }) => r.category)))

const statusMir = JSON.parse(await mir.tools.get('kb_folder_status')!.execute({}))
check('kb_folder_status 标注 mirror', statusMir.mode === 'mirror', JSON.stringify(statusMir.mode))

const importBlocked = JSON.parse(await mir.tools.get('kb_import')!.execute({ path: join(mir.tree, '技术', '规范.md') }))
check('映射模式 kb_import 被拒', typeof importBlocked.error === 'string' && importBlocked.error.includes('只读'), JSON.stringify(importBlocked).slice(0, 120))
check('拒绝时带 mode', importBlocked.mode === 'mirror')

const firstId = listMir.rows[0]?.id
const updateBlocked = JSON.parse(await mir.tools.get('kb_update')!.execute({ id: firstId, category: '别的' }))
check('映射模式 kb_update 被拒', typeof updateBlocked.error === 'string', JSON.stringify(updateBlocked).slice(0, 100))

const deleteBlocked = JSON.parse(await mir.tools.get('kb_delete')!.execute({ id: firstId }))
check('映射模式 kb_delete 被拒', typeof deleteBlocked.error === 'string', JSON.stringify(deleteBlocked).slice(0, 100))

const stillThere = JSON.parse(await mir.tools.get('kb_list')!.execute({}))
check('拒绝删除后条目仍在', stillThere.matched === listMir.matched, `${stillThere.matched} vs ${listMir.matched}`)

const synced = JSON.parse(await mir.tools.get('kb_folder_sync')!.execute({}))
check('映射模式可手动同步', synced.folder === 'all' && typeof synced.scanned === 'number', JSON.stringify(synced).slice(0, 120))

const queryHit = JSON.parse(await mir.tools.get('kb_query')!.execute({ query: '绝缘电阻' }))
check('检索命中', queryHit.matched > 0, `matched=${queryHit.matched}`)
mir.dispose()

console.log('\n[3] 配置化切块生效')
const small = await mount({ mode: 'upload', chunkMax: 200, minChunk: 0 })
// 造一个多行长文件，切块上限 200 应该产生多块
const longPath = join(small.tree, '技术', '长文.md')
const lines = Array.from({ length: 40 }, (_, i) => `第 ${i} 行：这是一段用于测试切块参数的文字。`).join('\n')
writeFileSync(longPath, `# 长文\n\n${lines}\n`, 'utf8')
const impSmall = JSON.parse(await small.tools.get('kb_import')!.execute({ path: longPath }))
check('chunkMax=200 产生多块', impSmall.imported > 1, `imported=${impSmall.imported}`)
small.dispose()

const big = await mount({ mode: 'upload', chunkMax: 20000, minChunk: 0 })
const impBig = JSON.parse(await big.tools.get('kb_import')!.execute({ path: join(big.tree, '技术', '规范.md') }))
check('大 chunkMax 下短文件仍是 1 块', impBig.imported === 1, `imported=${impBig.imported}`)
big.dispose()

console.log(`\nRESULT pass=${pass} fail=${fail}`)
process.exit(fail === 0 ? 0 : 1)
