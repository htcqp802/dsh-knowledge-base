/**
 * 目录选择弹窗 —— 给设置面板的「监控目录」用（内置浏览器的回落方案）。
 *
 * 首选路径是后端 /api/kb/pick-folder 弹宿主原生对话框（Electron 下可切盘符、
 * 输入路径、搜索）；仅当宿主不是 Electron（native:false）时才打开本组件，
 * 走 /api/kb/browse 端点逐级浏览磁盘目录树，选中后回填路径输入框。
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