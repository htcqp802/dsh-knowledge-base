/**
 * dsh-knowledge-base — 文件解析与切块（通用）。
 *
 * 支持的格式与解析方式（按可用性降级）：
 *   md / txt / json / yml   直读文本（零依赖）
 *   csv / tsv               内置解析：编码自动识别（UTF-8/GB18030/Big5）+ RFC 4180（零依赖）
 *   docx / docm             Python(python-docx) → 内置解 zip 读 XML → soffice/pandoc
 *   xlsx / xlsm             Python(openpyxl) → 内置解 zip 读 XML → soffice
 *   doc（97-2003）          soffice → 内置 OLE2 + Word97 分片表
 *   xls（97-2003）          soffice → 内置 OLE2 + BIFF8 → pandas/xlrd
 *   pdf                     pdftotext → 内置 pdfjs-dist（跨平台，零系统依赖）
 *
 * 大文档按标题/段落切块，每块一条知识条目，检索更精准。
 */
import { type OfficeParseOptions } from './office.ts';
export interface Chunk {
    name: string;
    summary: string;
    payload: string;
}
export interface ParsedDocument {
    source: string;
    chunks: Chunk[];
}
/** 解析选项（透传给 Office 解析层）。 */
export interface ParseOptions extends OfficeParseOptions {
}
/** 读取文件文本。不支持的格式抛出带指引的错误。 */
export declare function readTextFile(filePath: string, options?: ParseOptions): Promise<string>;
/** 按标题/段落切块。块上限约 2000 字符，超限硬切。 */
export declare function chunkText(text: string, sourceName: string): Chunk[];
/** 解析并切块一个文件。 */
export declare function parseDocument(filePath: string, options?: ParseOptions): Promise<ParsedDocument>;
/**
 * 启发式建议分类：把文件名与首段文本与类别名/类别关键词做匹配，
 * 命中第一个即返回；未命中返回空（由用户/AI 决定）。
 */
export declare function suggestCategory(filePath: string, text: string, categories: readonly string[]): string | undefined;
//# sourceMappingURL=parse.d.ts.map