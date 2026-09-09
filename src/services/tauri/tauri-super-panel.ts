// @author ixxxxoooo
// Tauri 桥接：超级面板、智能预览与辅助功能

import { invoke } from '@tauri-apps/api/core';

/** 智能预览检测结果 */
export interface SmartPreview {
  type:
    | 'Timestamp'
    | 'Url'
    | 'Color'
    | 'IpAddress'
    | 'Json'
    | 'MathExpr'
    | 'Email'
    | 'FilePath'
    | 'FinderSelection'
    | 'Base64'
    | 'UrlEncoded'
    | 'Jwt'
    | 'CodeSnippet'
    | 'PhoneNumber'
    | 'UnitConversion'
    | 'Dictionary'
    | 'Translation'
    | 'PlainText'
  // Dictionary
  word?: string
  phonetic?: string
  definition?: string
  // Timestamp / Base64 / Phone / UrlEncoded / etc.
  original?: string
  formatted?: string
  relative?: string
  // Url
  url?: string
  domain?: string
  protocol?: string
  // Color
  value?: string
  hex?: string
  rgb?: string
  // IpAddress
  ip?: string
  version?: string
  // Json / CodeSnippet
  line_count?: number
  // MathExpr
  expr?: string
  result?: string
  // Email
  email?: string
  // Translation
  source?: string
  detected_lang?: string
  // PlainText / FinderSelection
  summary?: string
  char_count?: number
  word_count?: number
  // FilePath
  path?: string
  exists?: boolean
  is_dir?: boolean
  file_name?: string
  ext?: string
  file_size?: number
  // FinderSelection
  paths?: string[]
  count?: number
  // Base64 / UrlEncoded
  decoded?: string
  is_text?: boolean
  // Jwt
  token?: string
  header?: string
  payload?: string
  expired?: boolean
  // CodeSnippet
  language?: string
  // UnitConversion
  from_val?: number
  from_unit?: string
  conversions?: string[]
}

/** 智能预览检测 */
export async function smartPreviewDetect(text: string): Promise<SmartPreview[]> {
  return invoke('smart_preview_detect', { text });
}

/** 辅助功能权限诊断 */
export interface AccessibilityStatus {
  trusted: boolean
  executable_path: string
  is_app_bundle: boolean
  bundle_id: string | null
  hint: string
}

/** 检查辅助功能权限 */
export async function checkAccessibilityPermission(): Promise<boolean> {
  return invoke('check_accessibility_permission');
}

/** 获取辅助功能权限诊断详情 */
export async function getAccessibilityStatus(): Promise<AccessibilityStatus> {
  return invoke('get_accessibility_status');
}

/** 请求辅助功能权限 */
export async function requestAccessibilityPermission(): Promise<boolean> {
  return invoke('request_accessibility_permission');
}

/** 打开系统辅助功能设置页 */
export async function openAccessibilitySettings(): Promise<void> {
  return invoke('open_accessibility_settings');
}

/** 获取超级面板鼠标触发状态 */
export async function getSuperPanelMouseEnabled(): Promise<boolean> {
  return invoke('get_super_panel_mouse_enabled');
}

/** 设置超级面板鼠标触发开关 */
export async function setSuperPanelMouseEnabled(enabled: boolean): Promise<void> {
  return invoke('set_super_panel_mouse_enabled', { enabled });
}

/** 获取超级面板鼠标长按阈值（毫秒） */
export async function getSuperPanelMouseThreshold(): Promise<number> {
  return invoke('get_super_panel_mouse_threshold');
}

/** 设置超级面板鼠标长按阈值（毫秒） */
export async function setSuperPanelMouseThreshold(threshold: number): Promise<void> {
  return invoke('set_super_panel_mouse_threshold', { threshold });
}

/** 获取超级面板鼠标中键触发状态 */
export async function getSuperPanelMiddleClickEnabled(): Promise<boolean> {
  return invoke('get_super_panel_middle_click_enabled');
}

/** 设置超级面板鼠标中键触发开关 */
export async function setSuperPanelMiddleClickEnabled(enabled: boolean): Promise<void> {
  return invoke('set_super_panel_middle_click_enabled', { enabled });
}

/** 模拟 Cmd+V 粘贴替换选中文本 */
export async function pasteAndReplaceText(text: string): Promise<void> {
  return invoke('paste_and_replace_text', { text });
}

/** 让 Fasty 失焦并延时模拟 Cmd+V 粘贴到目标应用（默认 120ms） */
export async function simulatePaste(delayMs?: number): Promise<void> {
  return invoke('simulate_paste', { delay_ms: delayMs });
}

/** 获取 Finder 中选中的文件列表 */
export async function getFinderSelection(): Promise<string[]> {
  return invoke('get_finder_selection');
}

/** 主动调起超级面板 */
export async function triggerSuperPanel(): Promise<void> {
  return invoke('trigger_super_panel');
}
