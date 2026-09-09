// @author ixxxxoooo
// ToDo 待办插件类型定义

/** 待办项 */
export interface TodoItem {
  id: string
  text: string
  done: boolean
  priority: 0 | 1 | 2
  group: string
  createdAt: number
  /** 截止时间戳（毫秒） */
  dueAt?: number
  /** 是否已发送过提醒 */
  reminded?: boolean
}

/** 列表过滤类型 */
export type TodoFilter = 'all' | 'active' | 'done';
