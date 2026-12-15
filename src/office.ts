/**
 * dsh-knowledge-base — Office 文档文本提取编排（docx / xlsx / doc / xls）。
 *
 * 分层降级，任一层成功即返回：
 *
 *   docx / xlsx
 *     ① Python（python-docx / openpyxl）：结构信息最全（标题层级、表格、多工作表）
 *     ② 内置 JS（./ooxml.ts）：zipsrc 解 zip → 直读 XML（零依赖，任何环境可用）
 *     ③ 外部转换器：soffice / pandoc → 纯文本
 *
 *   doc / xls（97-2003 二进制）
 *     ① 外部转换器：soffice（LibreOffice）→ 转成 txt/csv
 *     ② 内置 JS：cfb 解 OLE2 → BIFF8 / Word97 分片表（零依赖）
 *     ③ Python：pandas + xlrd（仅 xls，若用户环境已装）
 *
 * Python 解释器探测顺序：config.pythonPath → 环境变量 DSH_KB_PYTHON → DSH 内置运行时 → PATH。
 * 模块可用性探一次即缓存，避免反复起进程。
 */

import { existsSync, readFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCommand } from './subproc.ts'
import { extractDocxFromXml, extractXlsxFromXml } from './ooxml.ts'
import { parseDoc } from './doc.ts'
import { parseXls } from './xls.ts'

/** 外部命令超时（毫秒）。Python 首次导入库较慢，给宽松一些。 */
const SPAWN_TIMEOUT = 60_000
/** 外部命令输出上限（64MB）。 */
const MAX_BUFFER = 64 * 1024 * 1024

/**
 * Python 解释器探测结果缓存（进程内只探一次）。
 * 存 Promise 而非值，是为了并发请求共享同一次探测（避免同时起多个 python 进程）。
 */
let cachedPython: Promise<string | undefined> | undefined
/** 模块可用性缓存：`解释器::模块` → 探测 Promise。 */
const moduleCache = new Map<string, Promise<boolean>>()
/** soffice 定位结果缓存（Promise，只探一次）。 */
let cachedSoffice: Promise<string | undefined> | undefined

export interface OfficeParseOptions {
  /** 用户配置的 Python 解释器路径（空串表示自动探测）。 */
  pythonPath?: string
}

/** 解析 docx（.docx/.docm）为文本。 */
export async function parseDocx(filePath: string, options: OfficeParseOptions = {}): Promise<string> {
  const errors: string[] = []

  // ① Python + python-docx
  const viaPython = await tryDocxWithPython(filePath, options)
  if (viaPython.ok) return viaPython.text
  if (viaPython.reason !== undefined) errors.push(viaPython.reason)

  // ② 内置 JS（解 zip 读 XML）
  try {
    return extractDocxFromXml(filePath)
  } catch (error) {
    errors.push(`内置解析失败：${errorMessage(error)}`)
  }

  // ③ 外部转换器
  const viaConverter = await tryConverters(filePath, 'docx')
  if (viaConverter.ok) return viaConverter.text
  if (viaConverter.reason !== undefined) errors.push(viaConverter.reason)

  throw new Error(`无法解析 docx：${errors.join('；')}。请确认文件未加密，或另存为 .txt/.md 后导入`)
}

/** 解析 xlsx（.xlsx/.xlsm）为文本。 */
export async function parseXlsx(filePath: string, options: OfficeParseOptions = {}): Promise<string> {
  const errors: string[] = []

  // ① Python + openpyxl
  const viaPython = await tryXlsxWithPython(filePath, options)
  if (viaPython.ok) return viaPython.text
  if (viaPython.reason !== undefined) errors.push(viaPython.reason)

  // ② 内置 JS（解 zip 读 XML）
  try {
    return extractXlsxFromXml(filePath)
  } catch (error) {
    errors.push(`内置解析失败：${errorMessage(error)}`)
  }

  // ③ 外部转换器
  const viaConverter = await tryConverters(filePath, 'xlsx')
  if (viaConverter.ok) return viaConverter.text
  if (viaConverter.reason !== undefined) errors.push(viaConverter.reason)

  throw new Error(`无法解析 xlsx：${errors.join('；')}。请确认文件未加密，或另存为 .csv 后导入`)
}

/** 解析旧版 .doc（Word 97-2003）。 */
export async function parseLegacyDoc(filePath: string, options: OfficeParseOptions = {}): Promise<string> {
  const errors: string[] = []

  // ① 外部转换器（soffice 对老变体兼容性最好）
  const viaConverter = await tryConverters(filePath, 'doc')
  if (viaConverter.ok) return viaConverter.text
  if (viaConverter.reason !== undefined) errors.push(viaConverter.reason)

  // ② 内置 JS（CFB + Word97 分片表）
  try {
    const text = parseDoc(filePath)
    if (text.trim() !== '') return text
    errors.push('内置解析未取到正文')
  } catch (error) {
    errors.push(`内置解析失败：${errorMessage(error)}`)
  }

  throw new Error(
    `无法解析 .doc：${errors.join('；')}。` +
    '建议用 Word/LibreOffice 另存为 .docx 后重试（老版 .doc 变体较多，纯程序解析可能失败）',
  )
}

/** 解析旧版 .xls（Excel 97-2003）。 */
export async function parseLegacyXls(filePath: string, options: OfficeParseOptions = {}): Promise<string> {
  const errors: string[] = []

  // ① 外部转换器（soffice 可另存为 xlsx/csv）
  const viaConverter = await tryConverters(filePath, 'xls')
  if (viaConverter.ok) return viaConverter.text
  if (viaConverter.reason !== undefined) errors.push(viaConverter.reason)

  // ② 内置 JS（CFB + BIFF8）
  try {
    const sheets = parseXls(filePath)
    const text = sheetsToText(sheets)
    if (text.trim() !== '') return text
    errors.push('内置解析未取到单元格')
  } catch (error) {
    errors.push(`内置解析失败：${errorMessage(error)}`)
  }

  // ③ Python + pandas/xlrd（若环境已装）
  const viaPython = await tryXlsWithPython(filePath, options)
  if (viaPython.ok) return viaPython.text
  if (viaPython.reason !== undefined) errors.push(viaPython.reason)

  throw new Error(
    `无法解析 .xls：${errors.join('；')}。` +
    '建议用 Excel/LibreOffice 另存为 .xlsx 或 .csv 后重试',
  )
}

/** 工作表数组 → 统一文本格式（与 xlsx/csv 输出保持一致）。 */
export function sheetsToText(sheets: ReadonlyArray<{ name: string; rows: string[][] }>): string {
  const parts: string[] = []
  for (const sheet of sheets) {
    if (sheet.rows.length === 0) continue
    parts.push(`## ${sheet.name}`)
    for (const row of sheet.rows) {
      let end = row.length
      while (end > 0 && (row[end - 1] ?? '').trim() === '') end--
      const cells = row.slice(0, end).map((cell) => cell.replace(/\t/g, ' '))
      if (cells.length === 0) continue
      parts.push(cells.join('\t'))
    }
    parts.push('')
  }
  return parts.join('\n').trim()
}

// ── Python 路径 ────────────────────────────────────────────────────────────

interface Attempt {
  ok: boolean
  text: string
  reason?: string
}

/**
 * 探测可用的 Python 解释器（结果缓存，并发共享同一次探测）。
 *
 * 必须异步：起 Python 进程要 1~2 秒，同步版会冻结宿主事件循环。
 */
export async function detectPython(userPath?: string): Promise<string | undefined> {
  // 缓存不带 userPath 维度：探测顺序本身就把配置路径放在最前，
  // 同一进程内 syncSpec.pythonPath 不会变（改了要重启），无需分键。
  if (cachedPython !== undefined) return cachedPython
  cachedPython = probePython(userPath).catch(() => undefined)
  return cachedPython
}

/** 真正执行 Python 探测（按候选顺序逐个试跑）。 */
async function probePython(userPath?: string): Promise<string | undefined> {
  const candidates: string[] = []
  if (userPath !== undefined && userPath.trim() !== '') candidates.push(userPath.trim())
  const fromEnv = process.env.DSH_KB_PYTHON
  if (fromEnv !== undefined && fromEnv.trim() !== '') candidates.push(fromEnv.trim())

  // DSH 内置运行时：优先当前 DSH_HOME，其次默认用户目录下的 .dsh。
  // 两者都查是因为测试/多实例场景下 DSH_HOME 可能指向别处，而运行时通常装在默认位置。
  const homes = new Set<string>()
  if (process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '') homes.add(process.env.DSH_HOME)
  const defaultHome = join(homedir(), '.dsh')
  homes.add(defaultHome)
  const exeName = process.platform === 'win32' ? 'python.exe' : 'bin/python3'
  for (const home of homes) {
    const runtimePy = join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', exeName)
    if (existsSync(runtimePy)) candidates.push(runtimePy)
  }

  candidates.push('python', 'python3', 'py')

  for (const candidate of candidates) {
    if (await hasModule(candidate, 'sys')) return candidate
  }
  return undefined
}

/** 检查某 Python 是否可执行且能导入指定模块（结果缓存）。 */
function hasModule(python: string, module: string): Promise<boolean> {
  const key = `${python}::${module}`
  const cached = moduleCache.get(key)
  if (cached !== undefined) return cached
  const pending = runCommand(python, ['-c', `import ${module}`], {
    timeoutMs: 20_000,
    maxBuffer: MAX_BUFFER,
  }).then(result => result.status === 0)
  moduleCache.set(key, pending)
  return pending
}

/** docx → 文本（python-docx）。 */
async function tryDocxWithPython(filePath: string, options: OfficeParseOptions): Promise<Attempt> {
  const python = await detectPython(options.pythonPath)
  if (python === undefined) return { ok: false, text: '', reason: '未找到可用的 Python 解释器' }
  if (!await hasModule(python, 'docx')) return { ok: false, text: '', reason: 'Python 缺少 python-docx 模块' }
  const result = await runPythonScript(python, DOCX_SCRIPT, filePath)
  if (!result.ok) return { ok: false, text: '', reason: `python-docx 解析失败：${result.error}` }
  return { ok: true, text: result.stdout }
}

/** xlsx → 文本（openpyxl）。 */
async function tryXlsxWithPython(filePath: string, options: OfficeParseOptions): Promise<Attempt> {
  const python = await detectPython(options.pythonPath)
  if (python === undefined) return { ok: false, text: '', reason: '未找到可用的 Python 解释器' }
  if (!await hasModule(python, 'openpyxl')) return { ok: false, text: '', reason: 'Python 缺少 openpyxl 模块' }
  const result = await runPythonScript(python, XLSX_SCRIPT, filePath)
  if (!result.ok) return { ok: false, text: '', reason: `openpyxl 解析失败：${result.error}` }
  return { ok: true, text: result.stdout }
}

/** xls → 文本（pandas + xlrd；多数环境未装，仅作最后兜底）。 */
async function tryXlsWithPython(filePath: string, options: OfficeParseOptions): Promise<Attempt> {
  const python = await detectPython(options.pythonPath)
  if (python === undefined) return { ok: false, text: '', reason: '未找到可用的 Python 解释器' }
  if (!await hasModule(python, 'pandas')) return { ok: false, text: '', reason: 'Python 缺少 pandas 模块' }
  if (!await hasModule(python, 'xlrd')) return { ok: false, text: '', reason: 'Python 缺少 xlrd 模块（读取 .xls 所必需）' }
  const result = await runPythonScript(python, XLS_SCRIPT, filePath)
  if (!result.ok) return { ok: false, text: '', reason: `pandas/xlrd 解析失败：${result.error}` }
  return { ok: true, text: result.stdout }
}

interface PythonRun { ok: boolean; stdout: string; error: string }

/**
 * 执行 Python 脚本。脚本通过 `-c` 传入，目标路径作为 argv[1]，标准输出即提取的文本。
 * 强制 UTF-8 输出，避免 Windows 控制台默认 GBK 导致中文乱码。
 */
async function runPythonScript(python: string, script: string, filePath: string): Promise<PythonRun> {
  const result = await runCommand(python, ['-c', script, filePath], {
    timeoutMs: SPAWN_TIMEOUT,
    maxBuffer: MAX_BUFFER,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  })
  if (result.error !== '') return { ok: false, stdout: '', error: result.error }
  if (result.status !== 0) {
    return { ok: false, stdout: '', error: summarizePythonError(result.stderr) }
  }
  return { ok: true, stdout: result.stdout.trim(), error: '' }
}

/**
 * 把 Python 的完整 traceback 压缩成一句可读的原因。
 *
 * 原始 stderr 动辄十几行含栈帧与文件路径，直接写进 kb_file.message 会淹没 UI 且缺乏信息。
 * 这里取最后一行异常信息，并把常见异常翻译成中文提示。
 */
function summarizePythonError(stderr: string): string {
  const lines = stderr.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '')
  // 异常行通常是最后一行（形如 "docx.opc.exceptions.PackageNotFoundError: Package not found"）。
  const lastLine = lines[lines.length - 1] ?? ''
  const raw = lastLine !== '' ? lastLine : (lines[0] ?? '未知错误')
  const known: Array<[RegExp, string]> = [
    [/PackageNotFoundError/, '文件不是有效的 Office Open XML 文档（可能已损坏或实为老格式）'],
    [/BadZipFile|zipfile\.BadZipFile/, '文件 zip 结构损坏，无法解包'],
    [/PermissionError/, '文件被其他程序占用或无权读取'],
    [/password|encrypt/i, '文件已加密（受密码保护）'],
    [/No such file or directory|FileNotFoundError/, '文件不存在或路径不可访问'],
    [/ModuleNotFoundError.*xlrd/, '缺少 xlrd 模块'],
    [/ImportError|ModuleNotFoundError/, 'Python 缺少所需解析模块'],
    [/InvalidFileException/, '文件格式与扩展名不符'],
  ]
  for (const [pattern, message] of known) {
    if (pattern.test(raw)) return message
  }
  // 未知异常：去掉异常类的完整模块前缀，并截断，保证可读。
  const simplified = raw.replace(/^[A-Za-z0-9_.]*(Error|Exception):\s*/, '')
  return simplified.length > 160 ? `${simplified.slice(0, 160)}…` : simplified
}

/** python-docx 提取脚本：按文档顺序输出标题（## 标记）+ 段落 + 表格。 */
const DOCX_SCRIPT = `
import sys
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph

def iter_blocks(doc):
    body = doc.element.body
    for child in body.iterchildren():
        tag = child.tag.split('}')[-1]
        if tag == 'p':
            yield Paragraph(child, doc)
        elif tag == 'tbl':
            yield Table(child, doc)

doc = Document(sys.argv[1])
out = []
for block in iter_blocks(doc):
    if isinstance(block, Paragraph):
        text = block.text.strip()
        if not text:
            continue
        style = (block.style.name or '') if block.style is not None else ''
        if style.startswith('Heading') or style.startswith('标题') or style == 'Title':
            digits = ''.join(ch for ch in style if ch.isdigit()) or '1'
            out.append('')
            out.append('#' * min(int(digits), 6) + ' ' + text)
        else:
            out.append(text)
    else:
        rows = []
        for row in block.rows:
            cells = [c.text.strip().replace('\\n', ' ').replace('\\t', ' ') for c in row.cells]
            while cells and cells[-1] == '':
                cells.pop()
            if cells:
                rows.append('\\t'.join(cells))
        if rows:
            out.append('')
            out.extend(rows)
            out.append('')
print('\\n'.join(out))
`

/** openpyxl 提取脚本：逐工作表输出表名 + 行。 */
const XLSX_SCRIPT = `
import sys
from openpyxl import load_workbook
wb = load_workbook(sys.argv[1], data_only=True, read_only=True)
out = []
for ws in wb.worksheets:
    rows = []
    for row in ws.iter_rows(values_only=True):
        if row is None:
            continue
        cells = []
        for v in row:
            if v is None:
                cells.append('')
            elif isinstance(v, float) and v.is_integer():
                cells.append(str(int(v)))
            else:
                cells.append(str(v).replace('\\t', ' ').replace('\\n', ' '))
        while cells and cells[-1] == '':
            cells.pop()
        if cells:
            rows.append('\\t'.join(cells))
    if rows:
        out.append('## ' + str(ws.title))
        out.extend(rows)
        out.append('')
wb.close()
print('\\n'.join(out))
`

/** pandas/xlrd 提取脚本（.xls 专用兜底）。 */
const XLS_SCRIPT = `
import sys
import pandas as pd
sheets = pd.read_excel(sys.argv[1], sheet_name=None, header=None)
out = []
for name, df in sheets.items():
    if df.empty:
        continue
    out.append('## ' + str(name))
    for row in df.itertuples(index=False):
        cells = []
        for v in row:
            if v is None or (isinstance(v, float) and v != v):
                cells.append('')
            elif isinstance(v, float) and v.is_integer():
                cells.append(str(int(v)))
            else:
                cells.append(str(v).replace('\\t', ' ').replace('\\n', ' '))
        while cells and cells[-1] == '':
            cells.pop()
        if cells:
            out.append('\\t'.join(cells))
    out.append('')
print('\\n'.join(out))
`

// ── 内置 JS 路径（实现见 ./ooxml.ts）──────────────────────────────────────

/** docx：解 zip 读 XML 还原标题/段落/表格。 */
export function extractDocxWithJs(filePath: string): string {
  return extractDocxFromXml(filePath)
}

/** xlsx：解 zip 读 XML 还原工作表表格。 */
export function extractXlsxWithJs(filePath: string): string {
  return extractXlsxFromXml(filePath)
}
// ── 外部转换器 ─────────────────────────────────────────────────────────────

/** 用 soffice（LibreOffice）或 pandoc 转换后读取文本。 */
async function tryConverters(filePath: string, kind: 'doc' | 'docx' | 'xls' | 'xlsx'): Promise<Attempt> {
  // ① LibreOffice：转成纯文本（doc/docx）或 csv（xls/xlsx）
  const soffice = await findSoffice()
  if (soffice !== undefined) {
    const converted = await convertWithSoffice(soffice, filePath, kind)
    if (converted.ok) return converted
    if (converted.reason !== undefined) return { ok: false, text: '', reason: converted.reason }
  }
  // ② pandoc：仅支持 docx
  if (kind === 'docx') {
    const result = await runCommand('pandoc', [filePath, '-t', 'plain'], {
      timeoutMs: SPAWN_TIMEOUT,
      maxBuffer: MAX_BUFFER,
    })
    if (result.status === 0 && result.stdout.trim() !== '') {
      return { ok: true, text: result.stdout.trim() }
    }
  }
  return { ok: false, text: '', reason: '未安装 LibreOffice(soffice) 或 pandoc' }
}

/** 定位 soffice 可执行文件（结果缓存：未安装时不该每个文件都起一次 where）。 */
function findSoffice(): Promise<string | undefined> {
  if (cachedSoffice !== undefined) return cachedSoffice
  cachedSoffice = probeSoffice()
  return cachedSoffice
}

async function probeSoffice(): Promise<string | undefined> {
  const fromPath = await runCommand(process.platform === 'win32' ? 'where' : 'which', ['soffice'], {
    timeoutMs: 10_000,
  })
  if (fromPath.status === 0) {
    const first = fromPath.stdout.trim().split(/\r?\n/)[0]
    if (first !== undefined && first.trim() !== '' && existsSync(first.trim())) return first.trim()
  }
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
        'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
      ]
    : ['/usr/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice', '/opt/homebrew/bin/soffice']
  return candidates.find((p) => existsSync(p))
}

/** 用 soffice 转换到临时目录并读回文本。 */
async function convertWithSoffice(soffice: string, filePath: string, kind: 'doc' | 'docx' | 'xls' | 'xlsx'): Promise<Attempt> {
  let workDir: string | undefined
  try {
    workDir = await mkdtempAsync(join(tmpdir(), 'dsh-kb-office-'))
    const textMode = kind === 'doc' || kind === 'docx'
    const targetExt = textMode ? 'txt' : 'csv'
    // --headless 避免弹窗；-env:UserInstallation 隔离用户配置，防止已有实例的锁冲突。
    const convertTo = textMode ? 'txt:Text' : 'csv:Text - txt - csv (StarCalc)'
    const args = [
      '--headless', '--norestore', '--convert-to', convertTo,
      '--outdir', workDir,
      `-env:UserInstallation=file:///${join(workDir, 'profile').replaceAll('\\', '/')}`,
      filePath,
    ]
    const result = await runCommand(soffice, args, {
      timeoutMs: SPAWN_TIMEOUT,
      maxBuffer: MAX_BUFFER,
    })
    if (result.error !== '') return { ok: false, text: '', reason: `soffice 转换失败：${result.error}` }
    if (result.status !== 0) {
      const detail = result.stderr.trim().slice(0, 200) || '未知错误'
      return { ok: false, text: '', reason: `soffice 转换失败：${detail}` }
    }
    // 输出文件名 = 原文件名去掉扩展名 + 目标扩展名。
    const base = filePath.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
    const outPath = join(workDir, `${base}.${targetExt}`)
    if (!existsSync(outPath)) {
      return { ok: false, text: '', reason: 'soffice 未产出转换文件（可能加密或格式不受支持）' }
    }
    const text = readFileSync(outPath, 'utf8').trim()
    if (text === '') return { ok: false, text: '', reason: 'soffice 转换结果为空（可能是空文档）' }
    return { ok: true, text }
  } catch (error) {
    return { ok: false, text: '', reason: `soffice 转换异常：${errorMessage(error)}` }
  } finally {
    if (workDir !== undefined) await rmAsync(workDir)
  }
}

/** 异步建临时目录（避免 rmSync/mkdtempSync 占用宿主事件循环）。 */
async function mkdtempAsync(prefix: string): Promise<string> {
  const fsp = await import('node:fs/promises')
  return fsp.mkdtemp(prefix)
}

/** 异步删除目录树；失败忽略（临时目录本就是一次性的）。 */
async function rmAsync(dir: string): Promise<void> {
  try {
    const fsp = await import('node:fs/promises')
    await fsp.rm(dir, { recursive: true, force: true })
  } catch {
    // 清理失败不影响解析结果。
  }
}

/** 提取错误信息文本。 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
