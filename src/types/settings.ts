// @author ixxxxoooo
// 设置相关类型

/** 设置项 */
export interface SettingItem {
  key: string
  value: string
  updated_at: string
}

/** 自定义插件命令快捷键 */
export interface PluginShortcut {
  plugin_id: string
  command_name: string
  shortcut: string
}
