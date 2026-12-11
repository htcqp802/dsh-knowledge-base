/**
 * dsh-knowledge-base — `.xls`（Excel 97-2003 / BIFF8）文本提取。
 *
 * 走 OLE2 容器里的 `Workbook` 流，按 BIFF8 记录顺序解析单元格：
 *   BOUNDSHEET 工作表名与起始偏移
 *   SST        共享字符串表（可跨 CONTINUE 记录）
 *   LABELSST   指向 SST 的文本
 *   LABEL      内联文本
 *   NUMBER / RK / MULRK / FORMULA / BOOLERR  数值与布尔
 *
 * 输出按工作表分节（`## 表名` + 制表符分隔的行），可被通用切块逻辑按表切开。
 * 零第三方依赖。
 */
import { readFileSync } from 'node:fs';
import { openCfb, isOle2 } from "./cfb.js";
/** BIFF 记录类型（只列用到的）。 */
const REC = {
    BOF: 0x0809,
    EOF: 0x000a,
    BOUNDSHEET: 0x0085,
    SST: 0x00fc,
    CONTINUE: 0x003c,
    LABELSST: 0x00fd,
    LABEL: 0x0204,
    NUMBER: 0x0203,
    RK: 0x027e,
    MULRK: 0x00bd,
    FORMULA: 0x0006,
    STRING: 0x0207,
    BOOLERR: 0x0205,
};
/** 把 .xls 文件的文本按工作表提取出来。 */
export function parseXls(filePath) {
    const raw = readFileSync(filePath);
    if (!isOle2(raw))
        throw new Error('不是 OLE2 复合文档：请确认是 .xls（97-2003）而非 .xlsx 改名');
    const cfb = openCfb(filePath);
    const workbook = cfb.getStream('Workbook') ?? cfb.getStream('Book');
    if (workbook === undefined) {
        throw new Error('OLE2 容器里找不到 Workbook 流：文件可能不是 Excel 工作簿，或已加密');
    }
    return parseBiff8(workbook);
}
/** 解析 BIFF8 工作簿流。 */
function parseBiff8(stream) {
    // ── 第一遍：收集 BOUNDSHEET（工作表名 + 流内偏移），用来分表 ──────────────
    const sheets = [];
    for (const rec of iterateRecords(stream, 0, stream.length)) {
        if (rec.type !== REC.BOUNDSHEET)
            continue;
        const offset = rec.data.readUInt32LE(0);
        const cch = rec.data.readUInt8(6);
        const grbit = rec.data.readUInt8(7);
        // grbit bit0 = 1 表示 UTF-16LE，否则为单字节（cp1252）。
        const name = grbit & 0x01
            ? rec.data.subarray(8, 8 + cch * 2).toString('utf16le')
            : decodeSingleByte(rec.data.subarray(8, 8 + cch));
        sheets.push({ name: name.trim() === '' ? `Sheet${sheets.length + 1}` : name, offset });
    }
    // ── SST：先解析（全局共享，被各表 LABELSST 引用）────────────────────────
    const sharedStrings = parseSst(stream);
    // ── 第二遍：按工作表偏移逐表解析单元格 ─────────────────────────────────
    const result = [];
    const boundaries = sheets.length > 0
        ? sheets
        : [{ name: 'Sheet1', offset: 0 }];
    for (let i = 0; i < boundaries.length; i++) {
        const sheet = boundaries[i];
        if (sheet === undefined)
            continue;
        const end = boundaries[i + 1]?.offset ?? stream.length;
        const rows = parseSheetRecords(stream, sheet.offset, end, sharedStrings);
        result.push({ name: sheet.name, rows: trimEmptyRows(rows) });
    }
    // 没有任何内容时给一条占位，避免空表被当作解析失败。
    if (result.every((s) => s.rows.length === 0)) {
        return [{ name: sheets[0]?.name ?? 'Sheet1', rows: [] }];
    }
    return result;
}
/** 遍历记录序列（只做记录切分，不解释内容）。 */
function* iterateRecords(buf, start, end) {
    let pos = start;
    let guard = 0;
    const limit = Math.min(end, buf.length);
    while (pos + 4 <= limit && guard++ < 2_000_000) {
        const type = buf.readUInt16LE(pos);
        const length = buf.readUInt16LE(pos + 2);
        const dataStart = pos + 4;
        const dataEnd = Math.min(dataStart + length, limit);
        yield { type, data: buf.subarray(dataStart, dataEnd), offset: pos };
        pos = dataStart + length;
    }
}
/**
 * 解析 SST（共享字符串表）。
 *
 * SST 常被拆成 SST + 若干 CONTINUE 记录。每条字符串在续接边界上会重新给出
 * 一个 grbit 字节表示剩余字符是单字节还是双字节，因此必须按"块"而不是
 * "首尾拼接"的方式读取。
 */
function parseSst(stream) {
    const blocks = [];
    let inSst = false;
    for (const rec of iterateRecords(stream, 0, stream.length)) {
        if (rec.type === REC.SST) {
            inSst = true;
            blocks.push(rec.data);
            continue;
        }
        if (inSst && rec.type === REC.CONTINUE) {
            blocks.push(rec.data);
            continue;
        }
        if (inSst)
            break;
    }
    if (blocks.length === 0)
        return [];
    const reader = new BlockReader(blocks);
    // 头部：cstTotal(4) + cstUnique(4)
    reader.skip(4);
    const unique = reader.readUInt32();
    const out = [];
    for (let i = 0; i < unique; i++) {
        const str = reader.readRichString();
        if (str === undefined)
            break;
        out.push(str);
    }
    return out;
}
/**
 * 跨块读取器：readXxx 在块尾会无缝跳到下一块；
 * 唯一需要特殊处理的是"字符串字符数据"——换块时要吃掉新的 grbit 字节。
 */
class BlockReader {
    #blocks;
    #block = 0;
    #pos = 0;
    constructor(blocks) {
        this.#blocks = blocks;
    }
    #current() {
        return this.#blocks[this.#block];
    }
    /** 当前块剩余字节数。 */
    #remaining() {
        const cur = this.#current();
        return cur === undefined ? 0 : cur.length - this.#pos;
    }
    /** 前进到下一个块（跳过空块）。 */
    #advance() {
        while (this.#block < this.#blocks.length - 1) {
            this.#block++;
            this.#pos = 0;
            if (this.#remaining() > 0)
                return true;
        }
        return false;
    }
    skip(n) {
        let left = n;
        while (left > 0) {
            const avail = this.#remaining();
            if (avail <= 0) {
                if (!this.#advance())
                    return;
                continue;
            }
            const step = Math.min(avail, left);
            this.#pos += step;
            left -= step;
        }
    }
    readUInt16() {
        const bytes = this.readBytes(2);
        if (bytes.length < 2)
            return 0;
        return bytes.readUInt16LE(0);
    }
    readUInt32() {
        const bytes = this.readBytes(4);
        if (bytes.length < 4)
            return 0;
        return bytes.readUInt32LE(0);
    }
    /** 读原始字节（跨块时直接续接，不消耗 grbit）。 */
    readBytes(n) {
        const parts = [];
        let left = n;
        while (left > 0) {
            const cur = this.#current();
            if (cur === undefined)
                break;
            const avail = this.#remaining();
            if (avail <= 0) {
                if (!this.#advance())
                    break;
                continue;
            }
            const step = Math.min(avail, left);
            parts.push(cur.subarray(this.#pos, this.#pos + step));
            this.#pos += step;
            left -= step;
        }
        return Buffer.concat(parts);
    }
    /**
     * 读 XLUnicodeRichExtendedString：
     *   cch(2) + grbit(1) [+ cRun(2)] [+ cbExtRst(4)] + rgb + [rgRun] + [ExtRst]
     * 字符数据跨块时，新块开头有 1 字节 grbit（重设单/双字节）。
     */
    readRichString() {
        const cch = this.readUInt16();
        if (cch === 0)
            return '';
        const grbit = this.readBytes(1);
        if (grbit.length === 0)
            return undefined;
        const flags = grbit.readUInt8(0);
        let highByte = (flags & 0x01) !== 0;
        const hasRich = (flags & 0x08) !== 0;
        const hasExt = (flags & 0x04) !== 0;
        const runCount = hasRich ? this.readUInt16() : 0;
        const extSize = hasExt ? this.readUInt32() : 0;
        const parts = [];
        let read = 0;
        while (read < cch) {
            // 当前块字符耗尽 → 换块并读取新的 grbit。
            if (this.#remaining() <= 0) {
                if (!this.#advance())
                    break;
                const nextGrbit = this.readBytes(1);
                if (nextGrbit.length === 0)
                    break;
                highByte = (nextGrbit.readUInt8(0) & 0x01) !== 0;
            }
            const bytesPerChar = highByte ? 2 : 1;
            const canRead = Math.floor(this.#remaining() / bytesPerChar);
            if (canRead <= 0)
                continue;
            const take = Math.min(canRead, cch - read);
            parts.push(this.readBytes(take * bytesPerChar));
            read += take;
        }
        // 富文本格式与拼音信息跳过（不影响正文检索）。
        if (runCount > 0)
            this.skip(runCount * 4);
        if (extSize > 0)
            this.skip(extSize);
        const joined = Buffer.concat(parts);
        return highByte ? joined.toString('utf16le') : decodeSingleByte(joined);
    }
}
/** 解析一个工作表的记录段，返回行 × 列的字符串矩阵。 */
function parseSheetRecords(stream, start, end, sst) {
    const cells = [];
    let pendingFormula;
    for (const rec of iterateRecords(stream, start, end)) {
        // 工作表结束（第一个 EOF）即停止。
        if (rec.type === REC.EOF)
            break;
        const d = rec.data;
        switch (rec.type) {
            case REC.LABELSST: {
                if (d.length < 10)
                    break;
                const row = d.readUInt16LE(0);
                const col = d.readUInt16LE(2);
                const isst = d.readUInt32LE(6);
                cells.push({ row, col, text: sst[isst] ?? '' });
                break;
            }
            case REC.LABEL: {
                if (d.length < 8)
                    break;
                const row = d.readUInt16LE(0);
                const col = d.readUInt16LE(2);
                const cch = d.readUInt16LE(6);
                const grbit = d.length > 8 ? d.readUInt8(8) : 0;
                const text = grbit & 0x01
                    ? d.subarray(9, 9 + cch * 2).toString('utf16le')
                    : decodeSingleByte(d.subarray(9, 9 + cch));
                cells.push({ row, col, text });
                break;
            }
            case REC.NUMBER: {
                if (d.length < 14)
                    break;
                const row = d.readUInt16LE(0);
                const col = d.readUInt16LE(2);
                cells.push({ row, col, text: formatNumber(d.readDoubleLE(6)) });
                break;
            }
            case REC.RK: {
                if (d.length < 10)
                    break;
                const row = d.readUInt16LE(0);
                const col = d.readUInt16LE(2);
                cells.push({ row, col, text: formatNumber(decodeRk(d.readUInt32LE(6))) });
                break;
            }
            case REC.MULRK: {
                // row(2) colFirst(2) [xf(2) rk(4)]* colLast(2)
                if (d.length < 6)
                    break;
                const row = d.readUInt16LE(0);
                const colFirst = d.readUInt16LE(2);
                const count = Math.floor((d.length - 6) / 6);
                for (let i = 0; i < count; i++) {
                    const base = 4 + i * 6;
                    if (base + 6 > d.length)
                        break;
                    cells.push({ row, col: colFirst + i, text: formatNumber(decodeRk(d.readUInt32LE(base + 2))) });
                }
                break;
            }
            case REC.FORMULA: {
                // row(2) col(2) xf(2) result(8)...：末尾 2 字节若为 0xFFFF 表示结果为字符串，
                // 实际文本在下一条 STRING 记录里。
                if (d.length < 14)
                    break;
                const row = d.readUInt16LE(0);
                const col = d.readUInt16LE(2);
                const isString = d.length >= 14 && d.readUInt16LE(12) === 0xffff;
                if (isString) {
                    pendingFormula = { row, col };
                }
                else {
                    cells.push({ row, col, text: formatNumber(d.readDoubleLE(6)) });
                }
                break;
            }
            case REC.STRING: {
                if (pendingFormula === undefined)
                    break;
                if (d.length < 3) {
                    pendingFormula = undefined;
                    break;
                }
                const cch = d.readUInt16LE(0);
                const grbit = d.readUInt8(2);
                const text = grbit & 0x01
                    ? d.subarray(3, 3 + cch * 2).toString('utf16le')
                    : decodeSingleByte(d.subarray(3, 3 + cch));
                cells.push({ row: pendingFormula.row, col: pendingFormula.col, text });
                pendingFormula = undefined;
                break;
            }
            case REC.BOOLERR: {
                if (d.length < 8)
                    break;
                const row = d.readUInt16LE(0);
                const col = d.readUInt16LE(2);
                const value = d.readUInt8(6);
                const isError = d.readUInt8(7) !== 0;
                cells.push({ row, col, text: isError ? `#ERR${value}` : (value !== 0 ? 'TRUE' : 'FALSE') });
                break;
            }
            default:
                break;
        }
    }
    // 组装为矩阵（稀疏单元格按最大行列铺平）。
    if (cells.length === 0)
        return [];
    let maxRow = 0;
    let maxCol = 0;
    for (const c of cells) {
        if (c.row > maxRow)
            maxRow = c.row;
        if (c.col > maxCol)
            maxCol = c.col;
    }
    const rows = [];
    const grid = new Map();
    for (const c of cells) {
        let arr = grid.get(c.row);
        if (arr === undefined) {
            arr = new Array(maxCol + 1).fill('');
            grid.set(c.row, arr);
        }
        arr[c.col] = c.text;
    }
    for (let r = 0; r <= maxRow; r++) {
        rows.push(grid.get(r) ?? new Array(maxCol + 1).fill(''));
    }
    return rows;
}
/** 解码 RK 压缩数值。 */
function decodeRk(rk) {
    const isInt = (rk & 0x02) !== 0;
    let value;
    if (isInt) {
        // 有符号 30 位整数：算术右移 2 位。
        value = rk >> 2;
    }
    else {
        // 高 30 位是 IEEE754 双精度的高 32 位，低 32 位补 0。
        const buf = Buffer.alloc(8);
        buf.writeUInt32LE(0, 0);
        buf.writeUInt32LE(rk & 0xfffffffc, 4);
        value = buf.readDoubleLE(0);
    }
    if ((rk & 0x01) !== 0)
        value = value / 100;
    return value;
}
/** 数字转文本：去掉无意义的 .0，避免 "1" 被写成 "1.0"。 */
function formatNumber(value) {
    if (!Number.isFinite(value))
        return '';
    if (Number.isInteger(value))
        return String(value);
    // 保留足够的有效位但去掉浮点噪声（如 0.30000000000000004）。
    const rounded = Number(value.toPrecision(15));
    return String(rounded);
}
/** 去掉整行全空的行。 */
function trimEmptyRows(rows) {
    return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}
/** 单字节编码按 cp1252（西文）解码，失败时退回 latin1。 */
function decodeSingleByte(bytes) {
    try {
        return new TextDecoder('windows-1252').decode(bytes);
    }
    catch {
        return bytes.toString('latin1');
    }
}
//# sourceMappingURL=xls.js.map