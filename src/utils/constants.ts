// @author ixxxxoooo
// 全局通用常量 — 跨插件/跨模块共享的魔法数字与配置值
// 插件专用常量请放在插件目录下的 constants.ts 中

// ─── 时间相关（毫秒） ───

/** 复制成功反馈提示持续时长 */
export const COPY_FEEDBACK_DURATION_MS = 1500;

/** 默认防抖延迟 */
export const DEFAULT_DEBOUNCE_MS = 300;

/** 深度 watch 写入防抖延迟（pluginData 保存等） */
export const STORAGE_SAVE_DEBOUNCE_MS = 500;

/** 默认轮询刷新间隔 */
export const DEFAULT_POLL_INTERVAL_MS = 5000;
