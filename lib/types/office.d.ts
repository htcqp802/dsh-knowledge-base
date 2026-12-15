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
export interface OfficeParseOptions {
    /** 用户配置的 Python 解释器路径（空串表示自动探测）。 */
    pythonPath?: string;
}
/** 解析 docx（.docx/.docm）为文本。 */
export declare function parseDocx(filePath: string, options?: OfficeParseOptions): Promise<string>;
/** 解析 xlsx（.xlsx/.xlsm）为文本。 */
export declare function parseXlsx(filePath: string, options?: OfficeParseOptions): Promise<string>;
/** 解析旧版 .doc（Word 97-2003）。 */
export declare function parseLegacyDoc(filePath: string, options?: OfficeParseOptions): Promise<string>;
/** 解析旧版 .xls（Excel 97-2003）。 */
export declare function parseLegacyXls(filePath: string, options?: OfficeParseOptions): Promise<string>;
/** 工作表数组 → 统一文本格式（与 xlsx/csv 输出保持一致）。 */
export declare function sheetsToText(sheets: ReadonlyArray<{
    name: string;
    rows: string[][];
}>): string;
/**
 * 探测可用的 Python 解释器（结果缓存，并发共享同一次探测）。
 *
 * 必须异步：起 Python 进程要 1~2 秒，同步版会冻结宿主事件循环。
 */
export declare function detectPython(userPath?: string): Promise<string | undefined>;
/** docx：解 zip 读 XML 还原标题/段落/表格。 */
export declare function extractDocxWithJs(filePath: string): string;
/** xlsx：解 zip 读 XML 还原工作表表格。 */
export declare function extractXlsxWithJs(filePath: string): string;
//# sourceMappingURL=office.d.ts.map