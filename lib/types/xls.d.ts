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
export interface SheetData {
    name: string;
    rows: string[][];
}
/** 把 .xls 文件的文本按工作表提取出来。 */
export declare function parseXls(filePath: string): SheetData[];
//# sourceMappingURL=xls.d.ts.map