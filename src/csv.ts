/**
 * dsh-knowledge-base — CSV / TSV 文本提取。
 *
 * 三件事：
 *   1. 编码自动识别：BOM（UTF-8/UTF-16LE/BE）→ UTF-8 严格校验 → GB18030 → Big5 → latin1。
 *      中文 Excel 导出的 CSV 多为 GBK/GB18030，直接按 UTF-8 读会得到乱码。
 *   2. RFC 4180 解析：支持引号包裹、字段内换行、双引号转义、可配置分隔符。
 *   3. 输出为「表头行 + 制表符分隔的数据行」，与 .xls/.xlsx 的表格文本格式一致，
 *      便于通用切块逻辑统一处理。
 *
 * 零第三方依赖（GB18030/Big5 由 Node 内置 TextDecoder 提供）。
 */

import { readFileSync } from 'node:fs'

/** 自动探测出的编码，用于在条目标注里显示。 */
export interface CsvParseResult {
  text: string
  encoding: string
  rows: number
  columns: number
}

/** 解析 CSV/TSV 文件为文本。 */
export function parseCsv(filePath: string): CsvParseResult {
  const buffer = readFileSync(filePath)
  const delimiter = filePath.toLowerCase().endsWith('.tsv') ? '\t' : ','
  const { text: decoded, encoding } = decodeBuffer(buffer)
  const rows = parseDelimited(decoded, delimiter)
  return {
    text: rowsToText(rows),
    encoding,
    rows: rows.length,
    columns: rows.reduce((max, row) => Math.max(max, row.length), 0),
  }
}

/**
 * 由已读出的 buffer 生成 CSV/TSV 文本（编码自动识别）。
 *
 * 给异步读取路径复用：调用方用 `fs/promises.readFile` 拿到 buffer，
 * 避免在宿主进程内同步读文件。
 */
export function csvBufferToText(buffer: Buffer, filePath: string): string {
  const delimiter = filePath.toLowerCase().endsWith('.tsv') ? '\t' : ','
  const rows = parseDelimited(decodeBuffer(buffer).text, delimiter)
  return rowsToText(rows)
}

/**
 * 解码为文本：按「BOM → UTF-8 严格 → GB18030 → Big5 → latin1」逐级降级。
 * UTF-8 用 fatal 模式严格校验，避免把 GBK 内容误当 UTF-8 解出乱码。
 */
export function decodeBuffer(buffer: Buffer): { text: string; encoding: string } {
  // UTF-8 BOM
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return { text: buffer.subarray(3).toString('utf8'), encoding: 'utf-8' }
  }
  // UTF-16 BOM
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return { text: decodeWith('utf-16le', buffer.subarray(2)) ?? '', encoding: 'utf-16le' }
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return { text: decodeWith('utf-16be', buffer.subarray(2)) ?? '', encoding: 'utf-16be' }
  }

  const utf8 = decodeWith('utf-8', buffer, true)
  if (utf8 !== undefined) return { text: utf8, encoding: 'utf-8' }

  const gb18030 = decodeWith('gb18030', buffer)
  if (gb18030 !== undefined && looksSane(gb18030)) return { text: gb18030, encoding: 'gb18030' }

  const big5 = decodeWith('big5', buffer)
  if (big5 !== undefined && looksSane(big5)) return { text: big5, encoding: 'big5' }

  // 最后兜底：按 latin1 读，至少不丢字节。
  return { text: buffer.toString('latin1'), encoding: 'latin1' }
}

/** 用指定编码解码；fatal=true 时遇到非法序列返回 undefined。 */
function decodeWith(encoding: string, buffer: Buffer, fatal = false): string | undefined {
  try {
    return new TextDecoder(encoding, { fatal }).decode(buffer)
  } catch {
    return undefined
  }
}

/** 粗略判断解码结果是否合理（替换字符过多说明编码猜错了）。 */
function looksSane(text: string): boolean {
  if (text.length === 0) return true
  let bad = 0
  const step = Math.max(1, Math.floor(text.length / 2000))
  let sampled = 0
  for (let i = 0; i < text.length; i += step) {
    const code = text.codePointAt(i) ?? 0
    sampled++
    if (code === 0xfffd) bad++
  }
  return bad / Math.max(1, sampled) < 0.02
}

/**
 * RFC 4180 解析。
 * 双引号包裹的字段可含分隔符与换行；字段内的 `""` 表示一个字面双引号。
 */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0
  // 去掉行尾 \r，避免 CRLF 在字段尾留下 \r。
  while (i < text.length) {
    const ch = text[i] ?? ''
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      field += ch
      i++
      continue
    }
    if (ch === '"' && field === '') {
      inQuotes = true
      i++
      continue
    }
    if (ch === delimiter) {
      row.push(field)
      field = ''
      i++
      continue
    }
    if (ch === '\r') {
      // CRLF 或单独的 CR 都视为行结束。
      if (text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i++
      continue
    }
    if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i++
      continue
    }
    field += ch
    i++
  }
  // 收尾：最后一行没有换行符时也要收进去。
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

/** 行 → 文本：首行视作表头，输出为「表头：字段 | 字段」+ 每行制表符分隔。 */
function rowsToText(rows: string[][]): string {
  if (rows.length === 0) return ''
  const header = rows[0] ?? []
  const lines: string[] = []
  if (header.some((cell) => cell.trim() !== '')) {
    lines.push(`表头：${header.join(' | ')}`)
    lines.push('')
  }
  const bodyRows = header.some((cell) => cell.trim() !== '') ? rows.slice(1) : rows
  for (const row of bodyRows) {
    // 去掉行尾空单元格，让文本更紧凑。
    let end = row.length
    while (end > 0 && (row[end - 1] ?? '').trim() === '') end--
    const trimmed = row.slice(0, end)
    if (trimmed.length === 0) continue
    lines.push(trimmed.join('\t'))
  }
  return lines.join('\n')
}
