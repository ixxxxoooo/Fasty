// @author ixxxxoooo
// 剪贴板相关类型

/** 剪贴板条目 */
export interface ClipboardEntry {
  id: number
  content: string
  content_type: 'text' | 'image' | 'file'
  source_app: string | null
  is_pinned: boolean
  is_favorited: boolean
  created_at: string
}

/** 剪贴板分类标签 */
export type ClipboardCategory = 'all' | 'text' | 'image' | 'favorites';
