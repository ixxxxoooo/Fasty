// @author ixxxxoooo
// ToDo 待办插件类型定义

/** 优先级：0 普通 / 1 重要 / 2 紧急 */
export type TodoPriority = 0 | 1 | 2;

/** 待办项 */
export interface TodoItem {
  id: string
  text: string
  done: boolean
  priority: TodoPriority
  group: string
  createdAt: number
  /** 截止时间戳（毫秒） */
  dueAt?: number
  /**
   * 提前提醒偏移（相对 dueAt，毫秒）
   * 0 或未设置 = 到期时提醒；例如 15 * 60 * 1000 = 提前 15 分钟
   */
  remindBeforeMs?: number
  /**
   * 实际提醒触发时间（毫秒）
   * 稍后提醒（snooze）时写入；未设置则由 dueAt - remindBeforeMs 计算
   */
  remindAt?: number
  /** 当前提醒周期是否已发送过通知 */
  reminded?: boolean
}

/** 主区视图：单列列表 / 多列看板 */
export type TodoViewMode = 'list' | 'board';

/**
 * 侧栏导航键
 * - active / done / overdue：智能列表
 * - group:xxx：自定义分组
 */
export type TodoNavKey = 'active' | 'done' | 'overdue' | `group:${string}`;

/** 侧栏导航项 */
export interface TodoNavItem {
  key: TodoNavKey
  label: string
  count: number
  /** 是否为自定义分组 */
  isGroup?: boolean
}

/** 看板列 */
export interface TodoBoardColumn {
  key: TodoNavKey
  label: string
  items: TodoItem[]
  /** 往该列新增时使用的分组名（智能列表「待处理」用默认分组） */
  targetGroup: string
}
