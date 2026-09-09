// @author ixxxxoooo
// 系统 API 相关类型

/** 平台信息 */
export interface PlatformInfo {
  os: string
  arch: string
  family: string
}

/** 窗口类型信息 */
export interface WindowTypeInfo {
  window_type: 'main' | 'plugin' | 'detach'
  label: string
}

/** 文件选择对话框过滤器 */
export interface DialogFilter {
  name: string
  extensions: string[]
}

/** 文件选择对话框选项 */
export interface OpenDialogOptions {
  title?: string
  default_path?: string
  filters?: DialogFilter[]
  multiple?: boolean
  directory?: boolean
}

/** 文件保存对话框选项 */
export interface SaveDialogOptions {
  title?: string
  default_path?: string
  filters?: DialogFilter[]
}

/** 显示器信息 */
export interface DisplayInfo {
  name: string | null
  width: number
  height: number
  x: number
  y: number
  scale_factor: number
}

/** 鼠标位置 */
export interface CursorPosition {
  x: number
  y: number
}

/** 文件元数据 */
export interface FileMetadataInfo {
  size: number
  is_dir: boolean
  is_file: boolean
  readonly: boolean
  modified: string | null
  created: string | null
}

/** 目录项 */
export interface DirEntry {
  name: string
  path: string
  is_dir: boolean
  is_file: boolean
  size: number
}

/** 插件数据条目 */
export interface PluginDataItem {
  key: string
  value: string
  updated_at: string
}

/** HTTP 请求选项 */
export interface HttpRequestOptions {
  url: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  headers?: Record<string, string>
  body?: string
  timeout?: number
}

/** HTTP 响应 */
export interface HttpResponse {
  status: number
  headers: Record<string, string>
  body: string
}

/** 命令执行结果 */
export interface CommandResult {
  stdout: string
  stderr: string
  exit_code: number | null
}

/** 取色器结果 */
export interface ColorPickResult {
  hex: string
  rgb: string
  r: number
  g: number
  b: number
}

/** TTS 语音信息 */
export interface TtsVoice {
  name: string
  language: string
}

/** OCR 识别结果 */
export interface OcrResult {
  text: string
  blocks: OcrBlock[]
}

/** OCR 文本块 */
export interface OcrBlock {
  text: string
  confidence: number
  /** 文本块左上角 X（原图像素坐标） */
  x: number
  /** 文本块左上角 Y（原图像素坐标，原点在左上） */
  y: number
  /** 文本块宽度（原图像素坐标） */
  width: number
  /** 文本块高度（原图像素坐标） */
  height: number
}

/** 图片信息 */
export interface ImageInfo {
  width: number
  height: number
  format: string
  size: number
  color_type: string
}

/** 内置浏览器窗口配置 */
export interface BrowserOptions {
  id?: string
  width?: number
  height?: number
  title?: string
  visible?: boolean
  always_on_top?: boolean
  resizable?: boolean
  center?: boolean
  hide_on_close?: boolean
  user_agent?: string
  initialization_script?: string
}

/** 兼容旧命名 */
export type UbrowserOptions = BrowserOptions;
