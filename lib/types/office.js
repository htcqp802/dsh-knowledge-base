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
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractDocxFromXml, extractXlsxFromXml } from "./ooxml.js";
import { parseDoc } from "./doc.js";
import { parseXls } from "./xls.js";
/** 外部命令超时（毫秒）。Python 首次导入库较慢，给宽松一些。 */
const SPAWN_TIMEOUT = 60_000;
/** 外部命令输出上限（64MB）。 */
const MAX_BUFFER = 64 * 1024 * 1024;
/** Python 解释器探测结果缓存（进程内只探一次）。 */
let cachedPython;
/** 模块可用性缓存：`解释器::模块` → 是否可用。 */
const moduleCache = new Map();
/** 解析 docx（.docx/.docm）为文本。 */
export async function parseDocx(filePath, options = {}) {
    const errors = [];
    // ① Python + python-docx
    const viaPython = tryDocxWithPython(filePath, options);
    if (viaPython.ok)
        return viaPython.text;
    if (viaPython.reason !== undefined)
        errors.push(viaPython.reason);
    // ② 内置 JS（解 zip 读 XML）
    try {
        return extractDocxFromXml(filePath);
    }
    catch (error) {
        errors.push(`内置解析失败：${errorMessage(error)}`);
    }
    // ③ 外部转换器
    const viaConverter = tryConverters(filePath, 'docx');
    if (viaConverter.ok)
        return viaConverter.text;
    if (viaConverter.reason !== undefined)
        errors.push(viaConverter.reason);
    throw new Error(`无法解析 docx：${errors.join('；')}。请确认文件未加密，或另存为 .txt/.md 后导入`);
}
/** 解析 xlsx（.xlsx/.xlsm）为文本。 */
export async function parseXlsx(filePath, options = {}) {
    const errors = [];
    // ① Python + openpyxl
    const viaPython = tryXlsxWithPython(filePath, options);
    if (viaPython.ok)
        return viaPython.text;
    if (viaPython.reason !== undefined)
        errors.push(viaPython.reason);
    // ② 内置 JS（解 zip 读 XML）
    try {
        return extractXlsxFromXml(filePath);
    }
    catch (error) {
        errors.push(`内置解析失败：${errorMessage(error)}`);
    }
    // ③ 外部转换器
    const viaConverter = tryConverters(filePath, 'xlsx');
    if (viaConverter.ok)
        return viaConverter.text;
    if (viaConverter.reason !== undefined)
        errors.push(viaConverter.reason);
    throw new Error(`无法解析 xlsx：${errors.join('；')}。请确认文件未加密，或另存为 .csv 后导入`);
}
/** 解析旧版 .doc（Word 97-2003）。 */
export async function parseLegacyDoc(filePath, options = {}) {
    const errors = [];
    // ① 外部转换器（soffice 对老变体兼容性最好）
    const viaConverter = tryConverters(filePath, 'doc');
    if (viaConverter.ok)
        return viaConverter.text;
    if (viaConverter.reason !== undefined)
        errors.push(viaConverter.reason);
    // ② 内置 JS（CFB + Word97 分片表）
    try {
        const text = parseDoc(filePath);
        if (text.trim() !== '')
            return text;
        errors.push('内置解析未取到正文');
    }
    catch (error) {
        errors.push(`内置解析失败：${errorMessage(error)}`);
    }
    throw new Error(`无法解析 .doc：${errors.join('；')}。` +
        '建议用 Word/LibreOffice 另存为 .docx 后重试（老版 .doc 变体较多，纯程序解析可能失败）');
}
/** 解析旧版 .xls（Excel 97-2003）。 */
export async function parseLegacyXls(filePath, options = {}) {
    const errors = [];
    // ① 外部转换器（soffice 可另存为 xlsx/csv）
    const viaConverter = tryConverters(filePath, 'xls');
    if (viaConverter.ok)
        return viaConverter.text;
    if (viaConverter.reason !== undefined)
        errors.push(viaConverter.reason);
    // ② 内置 JS（CFB + BIFF8）
    try {
        const sheets = parseXls(filePath);
        const text = sheetsToText(sheets);
        if (text.trim() !== '')
            return text;
        errors.push('内置解析未取到单元格');
    }
    catch (error) {
        errors.push(`内置解析失败：${errorMessage(error)}`);
    }
    // ③ Python + pandas/xlrd（若环境已装）
    const viaPython = tryXlsWithPython(filePath, options);
    if (viaPython.ok)
        return viaPython.text;
    if (viaPython.reason !== undefined)
        errors.push(viaPython.reason);
    throw new Error(`无法解析 .xls：${errors.join('；')}。` +
        '建议用 Excel/LibreOffice 另存为 .xlsx 或 .csv 后重试');
}
/** 工作表数组 → 统一文本格式（与 xlsx/csv 输出保持一致）。 */
export function sheetsToText(sheets) {
    const parts = [];
    for (const sheet of sheets) {
        if (sheet.rows.length === 0)
            continue;
        parts.push(`## ${sheet.name}`);
        for (const row of sheet.rows) {
            let end = row.length;
            while (end > 0 && (row[end - 1] ?? '').trim() === '')
                end--;
            const cells = row.slice(0, end).map((cell) => cell.replace(/\t/g, ' '));
            if (cells.length === 0)
                continue;
            parts.push(cells.join('\t'));
        }
        parts.push('');
    }
    return parts.join('\n').trim();
}
/** 探测可用的 Python 解释器（结果缓存）。 */
export function detectPython(userPath) {
    if (cachedPython !== undefined)
        return cachedPython ?? undefined;
    const candidates = [];
    if (userPath !== undefined && userPath.trim() !== '')
        candidates.push(userPath.trim());
    const fromEnv = process.env.DSH_KB_PYTHON;
    if (fromEnv !== undefined && fromEnv.trim() !== '')
        candidates.push(fromEnv.trim());
    // DSH 内置运行时：优先当前 DSH_HOME，其次默认用户目录下的 .dsh。
    // 两者都查是因为测试/多实例场景下 DSH_HOME 可能指向别处，而运行时通常装在默认位置。
    const homes = new Set();
    if (process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '')
        homes.add(process.env.DSH_HOME);
    const defaultHome = join(homedir(), '.dsh');
    homes.add(defaultHome);
    const exeName = process.platform === 'win32' ? 'python.exe' : 'bin/python3';
    for (const home of homes) {
        const runtimePy = join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', exeName);
        if (existsSync(runtimePy))
            candidates.push(runtimePy);
    }
    candidates.push('python', 'python3', 'py');
    for (const candidate of candidates) {
        if (hasModule(candidate, 'sys')) {
            cachedPython = candidate;
            return candidate;
        }
    }
    cachedPython = null;
    return undefined;
}
/** 检查某 Python 是否可执行且能导入指定模块（结果缓存）。 */
function hasModule(python, module) {
    const key = `${python}::${module}`;
    const cached = moduleCache.get(key);
    if (cached !== undefined)
        return cached;
    const result = spawnSync(python, ['-c', `import ${module}`], {
        encoding: 'utf8',
        timeout: 20_000,
        maxBuffer: MAX_BUFFER,
    });
    const ok = result.status === 0;
    moduleCache.set(key, ok);
    return ok;
}
/** docx → 文本（python-docx）。 */
function tryDocxWithPython(filePath, options) {
    const python = detectPython(options.pythonPath);
    if (python === undefined)
        return { ok: false, text: '', reason: '未找到可用的 Python 解释器' };
    if (!hasModule(python, 'docx'))
        return { ok: false, text: '', reason: 'Python 缺少 python-docx 模块' };
    const result = runPythonScript(python, DOCX_SCRIPT, filePath);
    if (!result.ok)
        return { ok: false, text: '', reason: `python-docx 解析失败：${result.error}` };
    return { ok: true, text: result.stdout };
}
/** xlsx → 文本（openpyxl）。 */
function tryXlsxWithPython(filePath, options) {
    const python = detectPython(options.pythonPath);
    if (python === undefined)
        return { ok: false, text: '', reason: '未找到可用的 Python 解释器' };
    if (!hasModule(python, 'openpyxl'))
        return { ok: false, text: '', reason: 'Python 缺少 openpyxl 模块' };
    const result = runPythonScript(python, XLSX_SCRIPT, filePath);
    if (!result.ok)
        return { ok: false, text: '', reason: `openpyxl 解析失败：${result.error}` };
    return { ok: true, text: result.stdout };
}
/** xls → 文本（pandas + xlrd；多数环境未装，仅作最后兜底）。 */
function tryXlsWithPython(filePath, options) {
    const python = detectPython(options.pythonPath);
    if (python === undefined)
        return { ok: false, text: '', reason: '未找到可用的 Python 解释器' };
    if (!hasModule(python, 'pandas'))
        return { ok: false, text: '', reason: 'Python 缺少 pandas 模块' };
    if (!hasModule(python, 'xlrd'))
        return { ok: false, text: '', reason: 'Python 缺少 xlrd 模块（读取 .xls 所必需）' };
    const result = runPythonScript(python, XLS_SCRIPT, filePath);
    if (!result.ok)
        return { ok: false, text: '', reason: `pandas/xlrd 解析失败：${result.error}` };
    return { ok: true, text: result.stdout };
}
/**
 * 执行 Python 脚本。脚本通过 `-c` 传入，目标路径作为 argv[1]，标准输出即提取的文本。
 * 强制 UTF-8 输出，避免 Windows 控制台默认 GBK 导致中文乱码。
 */
function runPythonScript(python, script, filePath) {
    const result = spawnSync(python, ['-c', script, filePath], {
        encoding: 'utf8',
        timeout: SPAWN_TIMEOUT,
        maxBuffer: MAX_BUFFER,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    if (result.status !== 0) {
        return { ok: false, stdout: '', error: summarizePythonError(result.stderr ?? '') };
    }
    return { ok: true, stdout: (result.stdout ?? '').trim(), error: '' };
}
/**
 * 把 Python 的完整 traceback 压缩成一句可读的原因。
 *
 * 原始 stderr 动辄十几行含栈帧与文件路径，直接写进 kb_file.message 会淹没 UI 且缺乏信息。
 * 这里取最后一行异常信息，并把常见异常翻译成中文提示。
 */
function summarizePythonError(stderr) {
    const lines = stderr.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
    // 异常行通常是最后一行（形如 "docx.opc.exceptions.PackageNotFoundError: Package not found"）。
    const lastLine = lines[lines.length - 1] ?? '';
    const raw = lastLine !== '' ? lastLine : (lines[0] ?? '未知错误');
    const known = [
        [/PackageNotFoundError/, '文件不是有效的 Office Open XML 文档（可能已损坏或实为老格式）'],
        [/BadZipFile|zipfile\.BadZipFile/, '文件 zip 结构损坏，无法解包'],
        [/PermissionError/, '文件被其他程序占用或无权读取'],
        [/password|encrypt/i, '文件已加密（受密码保护）'],
        [/No such file or directory|FileNotFoundError/, '文件不存在或路径不可访问'],
        [/ModuleNotFoundError.*xlrd/, '缺少 xlrd 模块'],
        [/ImportError|ModuleNotFoundError/, 'Python 缺少所需解析模块'],
        [/InvalidFileException/, '文件格式与扩展名不符'],
    ];
    for (const [pattern, message] of known) {
        if (pattern.test(raw))
            return message;
    }
    // 未知异常：去掉异常类的完整模块前缀，并截断，保证可读。
    const simplified = raw.replace(/^[A-Za-z0-9_.]*(Error|Exception):\s*/, '');
    return simplified.length > 160 ? `${simplified.slice(0, 160)}…` : simplified;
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
`;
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
`;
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
`;
// ── 内置 JS 路径（实现见 ./ooxml.ts）──────────────────────────────────────
/** docx：解 zip 读 XML 还原标题/段落/表格。 */
export function extractDocxWithJs(filePath) {
    return extractDocxFromXml(filePath);
}
/** xlsx：解 zip 读 XML 还原工作表表格。 */
export function extractXlsxWithJs(filePath) {
    return extractXlsxFromXml(filePath);
}
// ── 外部转换器 ─────────────────────────────────────────────────────────────
/** 用 soffice（LibreOffice）或 pandoc 转换后读取文本。 */
function tryConverters(filePath, kind) {
    // ① LibreOffice：转成纯文本（doc/docx）或 csv（xls/xlsx）
    const soffice = findSoffice();
    if (soffice !== undefined) {
        const converted = convertWithSoffice(soffice, filePath, kind);
        if (converted.ok)
            return converted;
        if (converted.reason !== undefined)
            return { ok: false, text: '', reason: converted.reason };
    }
    // ② pandoc：仅支持 docx
    if (kind === 'docx') {
        const result = spawnSync('pandoc', [filePath, '-t', 'plain'], {
            encoding: 'utf8', timeout: SPAWN_TIMEOUT, maxBuffer: MAX_BUFFER,
        });
        if (result.status === 0 && (result.stdout ?? '').trim() !== '') {
            return { ok: true, text: (result.stdout ?? '').trim() };
        }
    }
    return { ok: false, text: '', reason: '未安装 LibreOffice(soffice) 或 pandoc' };
}
/** 定位 soffice 可执行文件。 */
function findSoffice() {
    const fromPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['soffice'], {
        encoding: 'utf8', timeout: 10_000,
    });
    if (fromPath.status === 0) {
        const first = (fromPath.stdout ?? '').trim().split(/\r?\n/)[0];
        if (first !== undefined && first.trim() !== '' && existsSync(first.trim()))
            return first.trim();
    }
    const candidates = process.platform === 'win32'
        ? [
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
        ]
        : ['/usr/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice', '/opt/homebrew/bin/soffice'];
    return candidates.find((p) => existsSync(p));
}
/** 用 soffice 转换到临时目录并读回文本。 */
function convertWithSoffice(soffice, filePath, kind) {
    let workDir;
    try {
        workDir = mkdtempSync(join(tmpdir(), 'dsh-kb-office-'));
        const textMode = kind === 'doc' || kind === 'docx';
        const targetExt = textMode ? 'txt' : 'csv';
        // --headless 避免弹窗；-env:UserInstallation 隔离用户配置，防止已有实例的锁冲突。
        const convertTo = textMode ? 'txt:Text' : 'csv:Text - txt - csv (StarCalc)';
        const args = [
            '--headless', '--norestore', '--convert-to', convertTo,
            '--outdir', workDir,
            `-env:UserInstallation=file:///${join(workDir, 'profile').replaceAll('\\', '/')}`,
            filePath,
        ];
        const result = spawnSync(soffice, args, {
            encoding: 'utf8', timeout: SPAWN_TIMEOUT, maxBuffer: MAX_BUFFER,
        });
        if (result.status !== 0) {
            const detail = (result.stderr ?? '').trim().slice(0, 200) || '未知错误';
            return { ok: false, text: '', reason: `soffice 转换失败：${detail}` };
        }
        // 输出文件名 = 原文件名去掉扩展名 + 目标扩展名。
        const base = filePath.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
        const outPath = join(workDir, `${base}.${targetExt}`);
        if (!existsSync(outPath)) {
            return { ok: false, text: '', reason: 'soffice 未产出转换文件（可能加密或格式不受支持）' };
        }
        const text = readFileSync(outPath, 'utf8').trim();
        if (text === '')
            return { ok: false, text: '', reason: 'soffice 转换结果为空（可能是空文档）' };
        return { ok: true, text };
    }
    catch (error) {
        return { ok: false, text: '', reason: `soffice 转换异常：${errorMessage(error)}` };
    }
    finally {
        if (workDir !== undefined)
            rmSync(workDir, { recursive: true, force: true });
    }
}
/** 提取错误信息文本。 */
function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
//# sourceMappingURL=office.js.map