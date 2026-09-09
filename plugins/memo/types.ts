// @author ixxxxoooo
// 备忘录插件类型定义

/** 单条备忘录 */
export interface MemoNote {
  id: string
  title: string
  content: string
  pinned: boolean
  updatedAt: number
}

/** 保存状态 */
export type MemoSaveStatus = 'saved' | 'saving' | 'unsaved';
