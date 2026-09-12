// @author ixxxxoooo
// ToDo 待办插件常量

/** 默认分组名（存储用，展示走 i18n） */
export const DEFAULT_GROUP = '默认';

/** 优先级图标标签（展示用符号，文案走 i18n） */
export const PRIORITY_LABELS = ['', '★', '🔥'] as const;

/** 优先级颜色（CSS Token / 语义色） */
export const PRIORITY_COLORS = ['var(--color-text-tertiary)', 'var(--color-warning)', 'var(--color-error)'] as const;

/** 优先级 i18n 键（tooltip / 选择器） */
export const PRIORITY_I18N_KEYS = [
  'todoList.priorityNormal',
  'todoList.priorityImportant',
  'todoList.priorityUrgent',
] as const;

/** 到期提醒轮询间隔（毫秒）— 已迁移至宿主 ReminderService，保留常量供对账参考 */
export const REMINDER_CHECK_INTERVAL_MS = 15_000;

/** 提前提醒预设（毫秒） */
export const REMIND_BEFORE_PRESETS = [
  { key: 'atDue', ms: 0 },
  { key: 'before5Min', ms: 5 * 60 * 1000 },
  { key: 'before15Min', ms: 15 * 60 * 1000 },
  { key: 'before30Min', ms: 30 * 60 * 1000 },
  { key: 'before1Hour', ms: 60 * 60 * 1000 },
] as const;

/** 稍后提醒预设（毫秒） */
export const SNOOZE_PRESETS = [
  { key: 'snooze10Min', ms: 10 * 60 * 1000 },
  { key: 'snooze1Hour', ms: 60 * 60 * 1000 },
  { key: 'snoozeTomorrow', ms: -1 }, // 特殊：明天 09:00
] as const;
