/**
 * 目录选择弹窗 —— 给设置面板的「监控目录」用。
 *
 * 本机 GUI 是纯 Web（非 Electron 渲染进程），拿不到原生 folder picker，
 * 所以走后端 /api/kb/browse 端点逐级浏览磁盘目录树，选中后回填路径输入框。
 *
 * 只列目录、不读文件内容；后端已过滤系统噪音目录并限制单层数量。
 * 样式全部走 DSH 主题 token，light / dark 自适应。
 */
import { type ReactNode } from 'react';
/** 手风琴式逐级浏览：进入子目录记录历史栈，支持「上一级」返回。 */
export declare function FolderPicker(props: {
    /** 打开时的初始路径（可为空 → 从锚点开始）。 */
    initialPath: string;
    /** 选定目录后回调（父组件负责关窗并回填）。 */
    onPick: (path: string) => void;
    /** 取消 / 关闭。 */
    onClose: () => void;
}): ReactNode;
//# sourceMappingURL=FolderPicker.d.ts.map