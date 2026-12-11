/**
 * dsh-knowledge-base — `.doc`（Word 97-2003 二进制）文本提取。
 *
 * `.doc` 是 OLE2 容器，正文在 `WordDocument` 流里。Word 97 起正文不再是连续区块，
 * 而是由「分片表（piece table / CLX）」描述的多段拼接：
 *   1. 读 FIB（文件信息块）判断版本，取 fcClx / lcbClx 定位 CLX；
 *   2. CLX 在 Table 流（`1Table` 或 `0Table`，由 FIB 标志位决定）；
 *   3. CLX 里的 PlcPcd 给出每个分片的字符区间与数据位置；
 *   4. 逐片读取，按压缩位区分单字节（cp1252）与 UTF-16LE。
 *
 * Word 6/95 等更老版本没有分片表，退回 fcMin..fcMac 的连续文本。
 * 零第三方依赖。
 */
import { readFileSync } from 'node:fs';
import { openCfb, isOle2 } from "./cfb.js";
/** FIB 魔数（Word 文档标识）。 */
const WORD_IDENT = 0xa5ec;
/** Word 97 起使用分片表的版本号阈值。 */
const NFIB_WORD97 = 193;
/** CLX 在 FIB rgFcLcb 中的固定偏移。 */
const FIB_FC_CLX = 0x01a2;
const FIB_LCB_CLX = 0x01a6;
/** 从 .doc 文件提取纯文本。 */
export function parseDoc(filePath) {
    const raw = readFileSync(filePath);
    if (!isOle2(raw)) {
        // 有些系统会把 .rtf 或纯文本存成 .doc 扩展名，尽力识别。
        const head = raw.subarray(0, 5).toString('latin1');
        if (head === '{\\rtf')
            throw new Error('这是 RTF 文件（扩展名为 .doc 但实为 RTF），请另存为 .docx 后重试');
        throw new Error('不是 OLE2 复合文档：请确认是 Word 97-2003 的 .doc 格式');
    }
    const cfb = openCfb(filePath);
    const main = cfb.getStream('WordDocument');
    if (main === undefined) {
        throw new Error('OLE2 容器里找不到 WordDocument 流：文件可能不是 Word 文档，或已加密（受密码保护）');
    }
    if (main.length < 0x200)
        throw new Error('WordDocument 流过短，文件可能已损坏');
    const ident = main.readUInt16LE(0);
    if (ident !== WORD_IDENT) {
        throw new Error(`Word 文档标识不匹配（0x${ident.toString(16)}）：文件可能已损坏或不是 .doc`);
    }
    const nFib = main.readUInt16LE(2);
    const flags = main.readUInt16LE(0x0a);
    // bit9 = fWhichTblStm：1 → 1Table，0 → 0Table。
    const tableName = (flags & 0x0200) !== 0 ? '1Table' : '0Table';
    // ── Word 97 及以上：走分片表 ────────────────────────────────────────────
    if (nFib >= NFIB_WORD97 && main.length > FIB_LCB_CLX + 4) {
        const fcClx = main.readUInt32LE(FIB_FC_CLX);
        const lcbClx = main.readUInt32LE(FIB_LCB_CLX);
        if (lcbClx > 0 && fcClx + lcbClx <= 0xffffffff) {
            const table = cfb.getStream(tableName);
            if (table === undefined) {
                throw new Error(`OLE2 容器里找不到 ${tableName} 流，无法读取分片表：文件可能已损坏`);
            }
            const clx = table.subarray(fcClx, Math.min(fcClx + lcbClx, table.length));
            const text = extractFromPieces(main, clx);
            if (text !== undefined && text.trim() !== '')
                return cleanupText(text);
        }
    }
    // ── 兜底：老版本（Word 6/95）或分片表缺失，正文是连续区间 ─────────────────
    const fcMin = main.length >= 0x20 ? main.readUInt32LE(0x18) : 0;
    const fcMac = main.length >= 0x20 ? main.readUInt32LE(0x1c) : main.length;
    if (fcMin > 0 && fcMac > fcMin && fcMac <= main.length) {
        const body = main.subarray(fcMin, fcMac);
        // 老版本正文多为单字节，但长度对齐时也可能是 UTF-16；取可读性更高的一种。
        const asSingle = decodeSingleByte(body);
        const asUtf16 = body.length % 2 === 0 ? body.toString('utf16le') : '';
        return cleanupText(pickMoreReadable(asSingle, asUtf16));
    }
    throw new Error('无法从 .doc 中提取正文：可能是罕见版本或已加密，请另存为 .docx 后重试');
}
/**
 * 解析 CLX 并逐分片读取正文。
 * CLX = 若干 Prc（0x01 前缀）+ 一个 Pcdt（0x02 前缀 + lcb(4) + PlcPcd）。
 */
function extractFromPieces(main, clx) {
    // 跳过 Prc 段，找到 Pcdt。
    let pos = 0;
    while (pos < clx.length) {
        const kind = clx[pos];
        if (kind === 0x01) {
            // Prc：0x01 + cbGrpprl(2) + 数据
            if (pos + 3 > clx.length)
                return undefined;
            const cb = clx.readUInt16LE(pos + 1);
            pos += 3 + cb;
            continue;
        }
        if (kind === 0x02) {
            if (pos + 5 > clx.length)
                return undefined;
            const lcb = clx.readUInt32LE(pos + 1);
            const plcStart = pos + 5;
            return readPlcPcd(main, clx.subarray(plcStart, Math.min(plcStart + lcb, clx.length)));
        }
        // 未知标记：放弃分片表，交给上层兜底。
        return undefined;
    }
    return undefined;
}
/**
 * PlcPcd：n+1 个 CP（4 字节）+ n 个 PCD（8 字节）。
 * 由 lcb 反推 n：lcb = 4(n+1) + 8n = 12n + 4。
 */
function readPlcPcd(main, plc) {
    if (plc.length < 4)
        return undefined;
    const n = Math.floor((plc.length - 4) / 12);
    if (n <= 0)
        return undefined;
    const parts = [];
    for (let i = 0; i < n; i++) {
        const cpStart = plc.readUInt32LE(i * 4);
        const cpEnd = plc.readUInt32LE((i + 1) * 4);
        const charCount = cpEnd - cpStart;
        if (charCount <= 0)
            continue;
        // PCD 紧跟在 CP 数组之后，每项 8 字节。
        const pcdOffset = (n + 1) * 4 + i * 8;
        if (pcdOffset + 8 > plc.length)
            break;
        const fcRaw = plc.readUInt32LE(pcdOffset + 2);
        // bit30 = fCompressed：1 表示单字节（cp1252），0 表示 UTF-16LE。
        const compressed = (fcRaw & 0x40000000) !== 0;
        const fc = fcRaw & 0x3fffffff;
        const byteCount = compressed ? charCount : charCount * 2;
        const byteStart = compressed ? Math.floor(fc / 2) : fc;
        if (byteStart >= main.length)
            continue;
        const slice = main.subarray(byteStart, Math.min(byteStart + byteCount, main.length));
        parts.push(compressed ? decodeSingleByte(slice) : slice.toString('utf16le'));
    }
    return parts.length > 0 ? parts.join('') : undefined;
}
/**
 * Word 正文控制符清理：
 *   0x0D 段落结束 → 换行
 *   0x07 单元格/行结束 → 制表符（表格）
 *   0x0B 手动换行 → 换行
 *   0x0C 分页符、0x1E 不间断连字符等 → 空白或保留
 * 其余控制字符一律去掉。
 */
function cleanupText(text) {
    return text
        .replace(/\r/g, '\n')
        .replace(/\x07/g, '\t')
        .replace(/\x0b/g, '\n')
        .replace(/\x0c/g, '\n')
        // 域代码字符（0x13 起始 / 0x14 分隔 / 0x15 结束）保留可见部分，去掉标记本身。
        .replace(/[\x13\x14\x15]/g, '')
        .replace(/[\x00-\x08\x0e-\x1f]/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
/** 两种候选解码结果里选可读性更高的一个（可打印字符占比 + 中文占比）。 */
function pickMoreReadable(single, utf16) {
    const score = (text) => {
        if (text === '')
            return -1;
        let good = 0;
        let bad = 0;
        for (const ch of text) {
            const code = ch.codePointAt(0) ?? 0;
            if (code === 0x0d || code === 0x0a || code === 0x09 || code === 0x07) {
                good++;
                continue;
            }
            if (code < 0x20) {
                bad++;
                continue;
            }
            if (code >= 0x4e00 && code <= 0x9fff) {
                good += 2;
                continue;
            }
            if (code >= 0x20 && code <= 0x7e) {
                good++;
                continue;
            }
            if (code === 0xfffd) {
                bad += 2;
                continue;
            }
            good++;
        }
        return (good - bad * 3) / Math.max(1, good + bad);
    };
    return score(utf16) > score(single) ? utf16 : single;
}
/** 单字节编码按 cp1252 解码，失败退回 latin1。 */
function decodeSingleByte(bytes) {
    try {
        return new TextDecoder('windows-1252').decode(bytes);
    }
    catch {
        return bytes.toString('latin1');
    }
}
//# sourceMappingURL=doc.js.map