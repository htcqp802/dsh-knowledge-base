/**
 * 验证：YAML 配置与共享配置层的协作。
 * 重点：cordis Config 里没有 mode 字段时，getSettings 仍能给出默认 upload；
 *       Config 的 folders/sync 能作为基础层被播撒进 config.json。
 */
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'kb-yaml-'))
process.env.DSH_HOME = HOME

const C = await import(new URL('../src/config.ts', import.meta.url).href)

let pass = 0
let fail = 0
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) { pass++; console.log(`  OK   ${name}`) } else { fail++; console.log(`  FAIL ${name} ${detail}`) }
}

console.log('[1] Config 只有 categories（cordis.patch.yml 的现状）')
const s1 = C.getSettings({ folders: [], sync: {} })
check('mode 默认 upload', s1.mode === 'upload', s1.mode)
check('config.json 已播撒', existsSync(C.settingsFilePath()))
const written = JSON.parse(readFileSync(C.settingsFilePath(), 'utf8'))
check('播撒文件含 mode', written.mode === 'upload', JSON.stringify(written.mode))
check('播撒文件含 folders', Array.isArray(written.folders))

console.log('\n[2] Config 提供 folders（基础层）')
rmSync(C.settingsFilePath(), { force: true })
const s2 = C.getSettings({ folders: [{ path: 'D:/我的文档', categoryDepth: 2 }], sync: { watch: false } })
check('folders 从 Config 播撒', s2.folders.length === 1, JSON.stringify(s2.folders))
check('categoryDepth 保留', s2.folders[0]?.categoryDepth === 2, String(s2.folders[0]?.categoryDepth))
check('sync.watch 保留', s2.sync.watch === false, String(s2.sync.watch))

console.log('\n[3] 用户在设置面板改了之后，文件层优先于 Config')
C.updateSettings({ mode: 'mirror', chunkMax: 800 })
const s3 = C.getSettings({ folders: [{ path: 'D:/别的目录' }], sync: { watch: true } })
check('mode 来自文件层', s3.mode === 'mirror', s3.mode)
check('chunkMax 来自文件层', s3.chunkMax === 800, String(s3.chunkMax))
// 注意：第 2 步播撒时已把 Config 的 folders 写进了 config.json，
// 此后改 YAML 的 folders 不再生效——这是「文件层优先」的必然结果。
// 要改目录，走设置面板（或删掉 config.json 让它重新播撒）。
check('folders 来自文件层（第 2 步播撒的值）', s3.folders[0]?.path === 'D:/我的文档', JSON.stringify(s3.folders))

console.log('\n[3b] 显式通过设置面板改 folders 才生效')
C.updateSettings({ folders: [{ path: 'D:/设置面板改的' }] })
const s3b = C.getSettings({ folders: [{ path: 'D:/YAML 里的' }] })
check('设置面板改的 folders 生效', s3b.folders[0]?.path === 'D:/设置面板改的', JSON.stringify(s3b.folders))

console.log('\n[4] 清空 config.json 后回到 Config 基础层')
rmSync(C.settingsFilePath(), { force: true })
const s4 = C.getSettings({ folders: [{ path: 'D:/恢复' }] })
check('folders 回到 Config', s4.folders[0]?.path === 'D:/恢复')
check('mode 回到默认', s4.mode === 'upload')

console.log(`\nRESULT pass=${pass} fail=${fail}`)
try { rmSync(HOME, { recursive: true, force: true }) } catch { /* 忽略 */ }
process.exit(fail === 0 ? 0 : 1)
