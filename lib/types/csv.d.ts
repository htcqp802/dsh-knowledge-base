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
/** 自动探测出的编码，用于在条目标注里显示。 */
export interface CsvParseResult {
    text: string;
    encoding: string;
    rows: number;
    columns: number;
}
/** 解析 CSV/TSV 文件为文本。 */
export declare function parseCsv(filePath: string): CsvParseResult;
/**
 * 由已读出的 buffer 生成 CSV/TSV 文本（编码自动识别）。
 *
 * 给异步读取路径复用：调用方用 `fs/promises.readFile` 拿到 buffer，
 * 避免在宿主进程内同步读文件。
 */
export declare function csvBufferToText(buffer: Buffer, filePath: string): string;
/**
 * 解码为文本：按「BOM → UTF-8 严格 → GB18030 → Big5 → latin1」逐级降级。
 * UTF-8 用 fatal 模式严格校验，避免把 GBK 内容误当 UTF-8 解出乱码。
 */
export declare function decodeBuffer(buffer: Buffer): {
    text: string;
    encoding: string;
};
/**
 * RFC 4180 解析。
 * 双引号包裹的字段可含分隔符与换行；字段内的 `""` 表示一个字面双引号。
 */
export declare function parseDelimited(text: string, delimiter: string): string[][];
//# sourceMappingURL=csv.d.ts.map