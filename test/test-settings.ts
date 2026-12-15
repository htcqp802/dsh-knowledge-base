/**
 * 验证：配置层（src/config.ts）。
 * 覆盖默认值、文件层优先、越界夹取、损坏回退、校验函数、模式判定。
 */
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'kb-cfg-'))
process.env.DSH_HOME = HOME

const C = await import(new URL('../src/config.ts', import.meta.url).href)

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

const file = C.settingsFilePath()

console.log('[1] 默认值播撒')
rmSync(file, { force: true })
const first = C.getSettings()
check('默认 mode=upload', first.mode === 'upload', first.mode)
check('默认 chunkMax=2000', first.chunkMax === 2000)
check('默认 minChunk=600', first.minChunk === 600)
check('默认 searchLimit=50', first.searchLimit === 50)
check('默认 listLimit=1000', first.listLimit === 1000)
check('默认 defaultCategory=未分类', first.defaultCategory === '未分类')
check('默认 dbPath 为空', first.dbPath === '')
check('config.json 已创建', existsSync(file))

console.log('\n[2] baseline 播撒（来自 cordis Config）')
rmSync(file, { force: true })
const seeded = C.getSettings({ chunkMax: 3000, folders: [{ path: 'D:/a' }] })
check('baseline 生效', seeded.chunkMax === 3000, String(seeded.chunkMax))
check('baseline folders 生效', seeded.folders.length === 1)
const reread = C.getSettings({ chunkMax: 9999 })
check('文件层优先于 baseline', reread.chunkMax === 3000, String(reread.chunkMax))

console.log('\n[3] 越界夹取')
writeFileSync(file, JSON.stringify({ chunkMax: 999999, minChunk: -5, searchLimit: 0, listLimit: 1e9 }), 'utf8')
const clamped = C.getSettings()
check('chunkMax 夹到 20000', clamped.chunkMax === 20000, String(clamped.chunkMax))
check('minChunk 夹到 0', clamped.minChunk === 0, String(clamped.minChunk))
check('searchLimit 夹到 1', clamped.searchLimit === 1, String(clamped.searchLimit))
check('listLimit 夹到 10000', clamped.listLimit === 10000, String(clamped.listLimit))

console.log('\n[4] minChunk 跟随 chunkMax')
writeFileSync(file, JSON.stringify({ chunkMax: 1000, minChunk: 5000 }), 'utf8')
check('minChunk 被压到 chunkMax', C.getSettings().minChunk === 1000)

console.log('\n[5] mode 判定')
for (const [raw, expected] of [['mirror', 'mirror'], ['upload', 'upload'], ['readonly', 'upload'], [123, 'upload'], [null, 'upload']] as const) {
  writeFileSync(file, JSON.stringify({ mode: raw }), 'utf8')
  const got = C.getSettings().mode
  check(`mode=${JSON.stringify(raw)} → ${expected}`, got === expected, got)
}

console.log('\n[6] 损坏文件不覆盖')
const broken = '{ 这不是 json'
writeFileSync(file, broken, 'utf8')
const recovered = C.getSettings({ searchLimit: 77 })
check('损坏时回落 baseline', recovered.searchLimit === 77, String(recovered.searchLimit))
check('损坏文件未被覆盖', readFileSync(file, 'utf8') === broken)

console.log('\n[7] dbPath 规范化')
writeFileSync(file, JSON.stringify({ dbPath: 'relative/path.sqlite' }), 'utf8')
check('相对路径视为未设置', C.getSettings().dbPath === '')
writeFileSync(file, JSON.stringify({ dbPath: 'D:/data/kb.sqlite' }), 'utf8')
check('绝对路径保留', C.getSettings().dbPath === 'D:/data/kb.sqlite')

console.log('\n[8] updateSettings 合并写盘')
rmSync(file, { force: true })
const saved = C.updateSettings({ chunkMax: 500, searchLimit: 20 })
check('返回值反映新值', saved.chunkMax === 500 && saved.searchLimit === 20)
check('未改动字段保持默认', saved.listLimit === 1000)
check('重新读取一致', C.getSettings().chunkMax === 500)

console.log('\n[9] validateSettingsPatch')
check('合法补丁无错误', C.validateSettingsPatch({ chunkMax: 1000 }).length === 0)
check('chunkMax 越界报错', C.validateSettingsPatch({ chunkMax: 10 }).length === 1)
check('非数字报错', C.validateSettingsPatch({ chunkMax: 'abc' }).length === 1)
check('非整数报错', C.validateSettingsPatch({ chunkMax: 1000.5 }).length === 1)
check('mode 非法报错', C.validateSettingsPatch({ mode: 'x' }).length === 1)
check('空分类名报错', C.validateSettingsPatch({ defaultCategory: '   ' }).length === 1)
check('相对 dbPath 报错', C.validateSettingsPatch({ dbPath: 'rel/x' }).length === 1)
check('空 dbPath 允许', C.validateSettingsPatch({ dbPath: '' }).length === 0)
check('minChunk > chunkMax 报错', C.validateSettingsPatch({ chunkMax: 1000, minChunk: 2000 }).length === 1)
check('chunkMax 低于下限且 minChunk 超限时报多条', C.validateSettingsPatch({ chunkMax: 100, minChunk: 200 }).length === 2)
check('folders 非数组报错', C.validateSettingsPatch({ folders: 'x' }).length === 1)
check('sync 非对象报错', C.validateSettingsPatch({ sync: [] }).length === 1)

console.log('\n[10] normalizeMode')
check('mirror', C.normalizeMode('mirror') === 'mirror')
check('其它一律 upload', C.normalizeMode('MIRROR') === 'upload' && C.normalizeMode(undefined) === 'upload')

console.log(`\nRESULT pass=${pass} fail=${fail}`)
try { rmSync(HOME, { recursive: true, force: true }) } catch { /* 忽略 */ }
process.exit(fail === 0 ? 0 : 1)
