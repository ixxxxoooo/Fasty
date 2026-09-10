// @author ixxxxoooo
// 搜索相关类型

/** 文件搜索结果 */
export interface FileResult {
  name: string
  path: string
  file_type: 'file' | 'folder'
  size: number | null
}

/** 搜索结果项 */
export interface SearchItem {
  id: string
  title: string
  subtitle: string
  icon: string
  item_type: 'plugin' | 'setting' | 'app' | 'file' | 'push' | 'web-quick'
  keywords: string[]
  score: number
  plugin_id: string | null
  /** 内容识别的输入快照，仅用于本次激活，不写入最近使用记录 */
  content_match?: {
    text: string
    feature_code: string
    match_type: string
  }
}

/** 活动窗口信息 — macOS 通过 Accessibility API 获取 @author ixxxxoooo */
export interface ActiveWindowInfo {
  /** 应用名称 */
  app_name: string
  /** 应用 Bundle ID */
  bundle_id: string | null
  /** 应用可执行文件名 */
  app_file: string
  /** 当前窗口标题 */
  window_title: string
}

/** 内容匹配结果 — 返回匹配的插件及功能详情 @author ixxxxoooo */
export interface ContentMatchResult {
  /** 匹配的插件 ID */
  plugin_id: string
  /** 匹配的功能编码 */
  feature_code: string
  /** 匹配类型: regex | over | img | files | window */
  match_type: string
  /** 匹配指令标签 */
  label: string
  /** 插件名称 */
  plugin_name: string
  /** 插件图标 */
  plugin_icon: string
}

/** 搜索框推送结果 — 参考 uTools mainPush */
export interface MainPushResult {
  icon: string
  title: string
  text: string
}
