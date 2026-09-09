// @author ixxxxoooo
// ToDo 待办插件常量

/** 默认分组名（存储用，展示走 i18n） */
export const DEFAULT_GROUP = '默认';

/** 优先级图标标签 */
export const PRIORITY_LABELS = ['', '⭐', '🔥'] as const;

/** 优先级颜色（CSS 变量或 hex） */
export const PRIORITY_COLORS = ['var(--color-text-tertiary)', '#f59e0b', '#ef4444'] as const;

/** 优先级 tooltip（中文，与原版一致） */
export const PRIORITY_TOOLTIPS = ['', '重要', '紧急'] as const;

/** 到期提醒轮询间隔（毫秒） */
export const REMINDER_CHECK_INTERVAL_MS = 15_000;
