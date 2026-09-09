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

/** 默认 HTTP 请求超时 */
export const HTTP_TIMEOUT_MS = 8000;

/** 默认轮询刷新间隔 */
export const DEFAULT_POLL_INTERVAL_MS = 5000;

// ─── UI 相关 ───

/** 列表最大渲染条目数（超出使用虚拟滚动或分页） */
export const MAX_LIST_RENDER_COUNT = 200;

/** 图片预览最大高度（像素） */
export const IMAGE_PREVIEW_MAX_HEIGHT = 500;

/** 使用 shallowRef 的列表长度阈值 */
export const SHALLOW_REF_THRESHOLD = 50;

// ─── 搜索相关 ───

/** 搜索结果优先级阈值（低于此值降权） */
export const SEARCH_PRIORITY_THRESHOLD = 500;

/** 搜索防抖延迟 */
export const SEARCH_DEBOUNCE_MS = 150;
