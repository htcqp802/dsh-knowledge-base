/**
 * 跑 test/ 下全部验证脚本。
 *
 * 这些脚本直接用 `node --experimental-strip-types` 加载 src/*.ts，
 * 不依赖 DSH 宿主，也不需要先构建。
 *
 * 用法：npm test
 */
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const testDir = join(here, '..', 'test')

const files = readdirSync(testDir).filter((f) => f.endsWith('.ts')).sort()
if (files.length === 0) {
  console.error('test/ 下没有 .ts 验证脚本')
  process.exit(1)
}

let failed = 0
for (const file of files) {
  process.stdout.write(`\n===== ${file} =====\n`)
  const result = spawnSync(process.execPath, ['--experimental-strip-types', join(testDir, file)], {
    stdio: 'inherit',
    // Node 的 SQLite 仍是实验特性，屏蔽提示噪音。
    env: { ...process.env, NODE_NO_WARNINGS: '1' },
  })
  if (result.status !== 0) {
    failed++
    console.error(`✗ ${file} 失败（exit ${result.status ?? 'signal'}）`)
  }
}

console.log(`\n${failed === 0 ? '✓ 全部通过' : `✗ ${failed} 个脚本失败`}（共 ${files.length} 个）`)
process.exit(failed === 0 ? 0 : 1)
