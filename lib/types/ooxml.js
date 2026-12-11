/**
 * dsh-knowledge-base — Office Open XML（docx/xlsx）纯 JS 文本提取。
 *
 * 这是 `office.ts` 里「Python 不可用」时的兜底实现，目标是**结构还原**而不只是抽文本：
 *   docx  → 标题样式（w:pStyle HeadingN）还原为 `## `，段落原样，表格按行合并为制表符分隔
 *   xlsx  → 工作表名作为 `## ` 小节，单元格按行合并为制表符分隔
 *
 * 之所以要单独成文件：`office.ts` 负责多路降级编排（Python/转换器/JS），
 * 这里专注 XML → 文本的结构还原，两者职责不同，便于各自测试。
 */
import { openZip } from "./zipsrc.js";
// ── 公共工具 ───────────────────────────────────────────────────────────────
/** 解码 XML 实体（Office 文档里常见的 5 个 + 数字实体）。 */
export function decodeXmlEntities(text) {
    return text
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&apos;', "'")
        .replaceAll('&amp;', '&')
        .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)));
}
/** 解一个 zip 条目为 UTF-8 文本；不存在返回 undefined。 */
function readZipText(zip, name) {
    const buf = zip.read(name);
    return buf === undefined ? undefined : buf.toString('utf8');
}
/** 折叠多余空行与行尾空白。 */
function tidy(text) {
    return text
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
// ── docx ───────────────────────────────────────────────────────────────────
/**
 * 提取 docx 正文。
 *
 * 按文档顺序遍历 `<w:body>` 的直接子节点（段落 `w:p` / 表格 `w:tbl`），这样表格
 * 不会被当作普通段落拆散。标题通过 `w:pStyle` 的 Heading1..6（或中文「标题 N」）识别。
 */
export function extractDocxFromXml(filePath) {
    const zip = openZip(filePath);
    const xml = readZipText(zip, 'word/document.xml');
    if (xml === undefined) {
        throw new Error('zip 内缺少 word/document.xml：可能不是 Word 文档（.docx/.docm）');
    }
    const bodyMatch = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(xml);
    const body = bodyMatch?.[1] ?? xml;
    const blocks = splitTopLevelBlocks(body);
    const lines = [];
    for (const block of blocks) {
        if (block.kind === 'paragraph') {
            const text = paragraphToText(block.xml);
            if (text.trim() === '') {
                // 保留一个空行作为段落分隔，但避免连续空行。
                if (lines.length > 0 && lines[lines.length - 1] !== '')
                    lines.push('');
                continue;
            }
            const headingLevel = headingOf(block.xml);
            lines.push(headingLevel > 0 ? `${'#'.repeat(Math.min(headingLevel, 6))} ${text.trim()}` : text);
        }
        else {
            const tableLines = tableToLines(block.xml);
            if (tableLines.length > 0) {
                if (lines.length > 0 && lines[lines.length - 1] !== '')
                    lines.push('');
                lines.push(...tableLines);
                lines.push('');
            }
        }
    }
    const text = tidy(lines.join('\n'));
    if (text !== '')
        return text;
    // 极简文档（没有 w:p / w:tbl）兜底：抽出全部 <w:t>。
    const fallback = [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
        .map((m) => decodeXmlEntities(m[1] ?? ''))
        .join('');
    if (fallback.trim() === '')
        throw new Error('docx 内没有可提取的文本内容（可能是空文档或仅含图片）');
    return tidy(fallback);
}
/** 标签边界：标签名之后必须是 `>`、`/` 或空白，否则是别的前缀相同标签（如 w:pPr vs w:p）。 */
const TAG_END = '[\\s/>]';
/**
 * 按文档顺序切出顶层的 `w:p` 与 `w:tbl`。
 *
 * 用深度计数扫描而不是非贪婪正则——因为表格可以嵌套段落，
 * 非贪婪匹配会在第一个 `</w:tbl>` 之前被内层结构误导。
 * 同时标签名必须精确匹配边界：`<w:p` 不能误配 `<w:pPr>`、`<w:tbl` 不能误配 `<w:tblPr>`。
 */
function splitTopLevelBlocks(body) {
    const startRe = new RegExp(`<(w:p|w:tbl)${TAG_END}`, 'g');
    const blocks = [];
    let cursor = 0;
    let match;
    while ((match = startRe.exec(body)) !== null) {
        const start = match.index;
        if (start < cursor)
            continue;
        const tag = match[1] ?? 'w:p';
        const end = findElementEnd(body, start, tag);
        if (end === -1)
            break;
        blocks.push({ kind: tag === 'w:tbl' ? 'table' : 'paragraph', xml: body.slice(start, end) });
        cursor = end;
        startRe.lastIndex = end;
    }
    return blocks;
}
/**
 * 找到 `<tag ...>` 对应结束标签之后的位置（含嵌套同名标签与自闭合标签）。
 * 返回结束位置之后的下标；找不到返回 -1。
 */
function findElementEnd(source, start, tag) {
    const tagRe = new RegExp(`<${tag}${TAG_END}|</${tag}>`, 'g');
    tagRe.lastIndex = start;
    let depth = 0;
    let match;
    while ((match = tagRe.exec(source)) !== null) {
        const whole = match[0];
        if (whole.startsWith('</')) {
            depth--;
            if (depth <= 0)
                return match.index + whole.length;
            continue;
        }
        // 开标签：判断自闭合（在 `>` 之前出现 `/`）。
        const tagEnd = source.indexOf('>', match.index);
        if (tagEnd === -1)
            return -1;
        const selfClosing = source[tagEnd - 1] === '/';
        if (!selfClosing)
            depth++;
        tagRe.lastIndex = tagEnd + 1;
    }
    return -1;
}
/** 段落内部 → 文本（处理 w:t / w:tab / w:br，并忽略被删除的修订文本）。 */
function paragraphToText(paragraphXml) {
    let out = '';
    // 去掉 deleted run（作者已删除的修订内容不应入库）。
    const cleaned = paragraphXml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, '');
    const tokenRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<w:cr\b[^>]*\/>/g;
    let m;
    while ((m = tokenRe.exec(cleaned)) !== null) {
        const whole = m[0];
        if (whole.startsWith('<w:t'))
            out += decodeXmlEntities(m[1] ?? '');
        else if (whole.startsWith('<w:tab'))
            out += '\t';
        else
            out += '\n';
    }
    return out;
}
/**
 * 识别标题级别：w:pStyle 为 Heading1..9，或中文样式名「标题 1」。
 * 识别不到返回 0（普通段落）。
 */
function headingOf(paragraphXml) {
    const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(paragraphXml);
    if (styleMatch === null)
        return 0;
    const style = (styleMatch[1] ?? '').trim();
    const english = /^Heading\s*(\d+)$/i.exec(style);
    if (english !== null)
        return Number(english[1]);
    const chinese = /^标题\s*(\d+)$/.exec(style);
    if (chinese !== null)
        return Number(chinese[1]);
    if (/^Title$/i.test(style))
        return 1;
    return 0;
}
/** 表格 → 每行一条制表符分隔的文本。 */
function tableToLines(tableXml) {
    const lines = [];
    // 行与单元格的正则都要带标签边界，避免 <w:trPr>/<w:tcPr> 被误当成 <w:tr>/<w:tc>。
    for (const rowMatch of tableXml.matchAll(/<w:tr[\s>]([\s\S]*?)<\/w:tr>/g)) {
        const rowXml = rowMatch[1] ?? '';
        const cells = [];
        for (const cellMatch of rowXml.matchAll(/<w:tc[\s>]([\s\S]*?)<\/w:tc>/g)) {
            const cellXml = cellMatch[1] ?? '';
            // 单元格内可能有多段，合并为一行（空格分隔），避免破坏表格结构。
            const paragraphs = [...cellXml.matchAll(/<w:p[\s>]([\s\S]*?)<\/w:p>/g)]
                .map((p) => paragraphToText(p[1] ?? '').replace(/\s*\n\s*/g, ' ').trim())
                .filter((t) => t !== '');
            cells.push(paragraphs.join(' '));
        }
        while (cells.length > 0 && (cells[cells.length - 1] ?? '') === '')
            cells.pop();
        if (cells.length > 0)
            lines.push(cells.join('\t'));
    }
    return lines;
}
// ── xlsx ───────────────────────────────────────────────────────────────────
/** 提取 xlsx 内容：每个工作表一个小节（`## 表名`）+ 制表符分隔的行。 */
export function extractXlsxFromXml(filePath) {
    const zip = openZip(filePath);
    const workbookXml = readZipText(zip, 'xl/workbook.xml');
    if (workbookXml === undefined)
        throw new Error('zip 内缺少 xl/workbook.xml：可能不是 Excel 工作簿');
    const sharedStrings = readSharedStrings(zip);
    const sheetPaths = readSheetRelPaths(zip);
    const parts = [];
    const sheetDefs = [...workbookXml.matchAll(/<sheet\b[^>]*\/?>/g)];
    for (const def of sheetDefs) {
        const tag = def[0];
        const name = /name="([^"]*)"/.exec(tag)?.[1] ?? 'Sheet';
        const relId = /r:id="([^"]*)"/.exec(tag)?.[1] ?? '';
        const target = sheetPaths.get(relId);
        if (target === undefined)
            continue;
        const sheetXml = readZipText(zip, target);
        if (sheetXml === undefined)
            continue;
        const rows = readSheetRows(sheetXml, sharedStrings);
        if (rows.length === 0)
            continue;
        parts.push(`## ${decodeXmlEntities(name)}`);
        parts.push(...rows);
        parts.push('');
    }
    if (parts.length === 0)
        throw new Error('xlsx 内没有可提取的单元格内容（可能是空工作簿）');
    return tidy(parts.join('\n'));
}
/** 读 sharedStrings.xml → 字符串数组（下标即索引；富文本多段 <t> 拼接）。 */
function readSharedStrings(zip) {
    const xml = readZipText(zip, 'xl/sharedStrings.xml');
    if (xml === undefined)
        return [];
    const out = [];
    // 必须整体匹配 <si>，再拼内部所有 <t>，否则富文本会被拆成多个答案。
    for (const si of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) {
        const inner = si[1] ?? '';
        if (inner === '') {
            out.push('');
            continue;
        }
        const texts = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXmlEntities(t[1] ?? ''));
        out.push(texts.join(''));
    }
    return out;
}
/** 读 workbook 关系表：rId → 工作表 XML 路径。 */
function readSheetRelPaths(zip) {
    const map = new Map();
    const xml = readZipText(zip, 'xl/_rels/workbook.xml.rels');
    if (xml === undefined) {
        // 没有关系表时按约定路径猜测（按 sheet 数字排序）。
        const names = zip.list()
            .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
            .sort((a, b) => {
            const na = Number(/(\d+)\.xml$/.exec(a)?.[1] ?? 0);
            const nb = Number(/(\d+)\.xml$/.exec(b)?.[1] ?? 0);
            return na - nb;
        });
        names.forEach((n, i) => map.set(`rId${i + 1}`, n));
        return map;
    }
    for (const rel of xml.matchAll(/<Relationship\b[^>]*\/?>/g)) {
        const tag = rel[0];
        const id = /Id="([^"]*)"/.exec(tag)?.[1];
        const target = /Target="([^"]*)"/.exec(tag)?.[1];
        if (id === undefined || target === undefined)
            continue;
        if (!target.includes('worksheets/'))
            continue;
        // Target 可能是相对（worksheets/sheet1.xml）或绝对（/xl/worksheets/sheet1.xml）。
        const normalized = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
        map.set(id, normalized);
    }
    return map;
}
/** 解析工作表 XML → 文本行（按列号对齐，空单元格占位）。 */
function readSheetRows(source, sharedStrings) {
    const lines = [];
    for (const rowMatch of source.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        const rowXml = rowMatch[1] ?? '';
        // 用列号定位，保证跨行的列对齐（表格缺列时不会整体左移）。
        const byColumn = new Map();
        for (const cellMatch of rowXml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
            const attrs = cellMatch[1] ?? '';
            const body = cellMatch[2] ?? '';
            const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? '';
            const column = columnIndexOf(ref);
            const value = cellValue(attrs, body, sharedStrings);
            if (value !== '')
                byColumn.set(column, value);
        }
        if (byColumn.size === 0)
            continue;
        const maxColumn = Math.max(...byColumn.keys());
        const cells = [];
        for (let c = 0; c <= maxColumn; c++)
            cells.push(byColumn.get(c) ?? '');
        while (cells.length > 0 && (cells[cells.length - 1] ?? '') === '')
            cells.pop();
        if (cells.length > 0)
            lines.push(cells.join('\t'));
    }
    return lines;
}
/** 解析单个单元格的值。 */
function cellValue(attrs, body, shared) {
    const type = /t="([^"]*)"/.exec(attrs)?.[1] ?? '';
    if (type === 'inlineStr') {
        return [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
            .map((t) => decodeXmlEntities(t[1] ?? ''))
            .join('')
            .replace(/\s*\n\s*/g, ' ');
    }
    const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
    if (raw === '')
        return '';
    if (type === 's')
        return shared[Number(raw)] ?? '';
    if (type === 'b')
        return raw === '1' ? 'TRUE' : 'FALSE';
    return decodeXmlEntities(raw).replace(/\s*\n\s*/g, ' ');
}
/** Excel 列名（A、B、AA…）→ 0 基列号。 */
function columnIndexOf(ref) {
    let index = 0;
    for (const ch of ref) {
        index = index * 26 + (ch.charCodeAt(0) - 64);
    }
    return Math.max(0, index - 1);
}
//# sourceMappingURL=ooxml.js.map