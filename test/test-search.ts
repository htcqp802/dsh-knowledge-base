/**
 * 验证：检索（src/kb.ts 的 searchKb）。
 * 覆盖拆词 AND、逐级放宽（剔除无命中词段 → 退 OR）、短语优先排序、
 * LIKE 通配符转义、limit 与 category 过滤。
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'kb-search-'))
process.env.DSH_HOME = HOME

const kb = await import(new URL('../src/kb.ts', import.meta.url).href)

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

const db = kb.openKb()
function add(category: string, name: string, payload: string): number {
  return kb.upsertEntry(db, { category, name, summary: '', payload, tags: [] })
}
function ids(q: string, extra: Record<string, unknown> = {}): number[] {
  return kb.searchKb(db, { query: q, ...extra }).map((r: { id: number }) => r.id)
}
function has(q: string, want: number[], extra: Record<string, unknown> = {}): boolean {
  const got = ids(q, extra)
  return want.every((w) => got.includes(w))
}

console.log('[1] 语料准备')
const D1 = add('产品手册', '干式变压器技术参数', '干式变压器技术参数：额定容量 1000kVA，短路阻抗 6%，绝缘等级 F 级。')
const D2 = add('产品手册', '干式变压器巡检记录', '干式变压器维修记录。干式变压器巡检记录。技术参数见附录一。技术参数见附录二。')
const D3 = add('产品手册', '开关柜五防联锁说明', '防止误分误合断路器。五防联锁说明。')
const D4 = add('售后', '变压器温控器显示异常排查', '检查传感器 Pt100 接线是否松动，测量控制回路电压。')
const D5 = add('售后', '噪声超标处理措施', '噪声超标时检查铁芯叠片松动与风机轴承磨损。')
const D6 = add('售后', '客户投诉处理时限', '接到投诉后 24 小时内响应并登记，7 个工作日内完成纠正措施。')
// D7 含「空格的精确短语」，用于短语优先排序
const D7 = add('产品手册', '干式变压器 技术参数表', '含空格的精确短语文档。')
check('语料已写入', D1 > 0 && D7 > 0)

console.log('\n[2] 单段查询行为不变')
check('短路阻抗 → D1', has('短路阻抗', [D1]))
check('噪声（2 字）→ D5', has('噪声', [D5]))
check('绝缘等级 → D1', has('绝缘等级', [D1]))
check('不存在的词组合 → 空', ids('不存在的词组合').length === 0)

console.log('\n[3] 拆词 AND')
check('干式变压器 技术参数 → D1,D2', has('干式变压器 技术参数', [D1, D2]))
check('变压器 短路阻抗 → D1', has('变压器 短路阻抗', [D1]))
check('干式变压器 短路阻抗 → D1', has('干式变压器 短路阻抗', [D1]))
check('中文标点切段 → D1,D2', has('干式变压器，技术参数', [D1, D2]))
check('全角空格切段 → D1,D2', has('干式变压器　技术参数', [D1, D2]))

console.log('\n[4] 剔除无命中词段后 AND')
check('干式变压器 短路阻抗 是多少 → D1', has('干式变压器 短路阻抗 是多少', [D1]))
check('全库没有的词 噪声 → D5', has('全库没有的词 噪声', [D5]))
check('全词段无命中 → 空', ids('甲乙丙丁 戊己庚辛').length === 0)

console.log('\n[5] 全词段有命中但无共同文档 → 退 OR')
check('开关柜 温控器 → D3,D4', has('开关柜 温控器', [D3, D4]))
check('噪声 客户投诉 → D5,D6', has('噪声 客户投诉', [D5, D6]))

console.log('\n[6] 短语优先排序')
const ranked = ids('干式变压器 技术参数')
check('短语命中 D7 排第一', ranked[0] === D7, JSON.stringify(ranked))
check('词频堆砌 D2 排在 D7 之后', ranked.includes(D2) && ranked.indexOf(D2) > ranked.indexOf(D7), JSON.stringify(ranked))

console.log('\n[7] limit 与 category')
check('limit=1 只返回 1 条', ids('变压器', { limit: 1 }).length === 1)
const afterSales = ids('变压器', { category: '售后' })
check('category=售后 含 D4', afterSales.includes(D4), JSON.stringify(afterSales))
check('category=售后 不含 D1', !afterSales.includes(D1), JSON.stringify(afterSales))
const orFiltered = ids('开关柜 温控器', { category: '售后' })
check('OR 放宽也遵守 category', orFiltered.includes(D4) && !orFiltered.includes(D3), JSON.stringify(orFiltered))

console.log('\n[8] LIKE 通配符转义')
// D1 正文含字面量「6%」，所以查 % 应只命中 D1，而不是全库。
check('% 只命中含字面 % 的 D1', JSON.stringify(ids('%')) === JSON.stringify([D1]), JSON.stringify(ids('%')))
check('_ 不误召回', ids('_').length === 0, JSON.stringify(ids('_')))
check('100% 不误召回（D1 含 1000kVA）', ids('100%').length === 0, JSON.stringify(ids('100%')))
check('噪声% 不误召回', ids('噪声%').length === 0, JSON.stringify(ids('噪声%')))

console.log(`\nRESULT pass=${pass} fail=${fail}`)
db.close()
try {
  rmSync(HOME, { recursive: true, force: true })
} catch {
  /* Windows 句柄释放有延迟，清理失败不影响结论 */
}
process.exit(fail === 0 ? 0 : 1)
