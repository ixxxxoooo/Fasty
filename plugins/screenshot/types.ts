// @author ixxxxoooo
// 截图插件类型定义

/** 截图历史记录 */
export interface ScreenshotRecord {
  id: string
  path: string
  thumbnail: string
  width: number
  height: number
  created_at: string
}

/** 截图命令返回结果 */
export interface CaptureResult {
  path: string
  width: number
  height: number
  /** Cocoa 屏幕坐标：内容左下角 X（点），用于编辑窗原位打开 */
  origin_x?: number
  origin_y?: number
  origin_w?: number
  origin_h?: number
}

/** 截图完成后的默认行为 */
export type AfterCaptureMode = 'overlay' | 'editor' | 'clipboard';

export const AFTER_CAPTURE_KEY = 'after_capture';
export const AFTER_CAPTURE_DEFAULT: AfterCaptureMode = 'overlay';

export function parseAfterCaptureMode(value: string | null | undefined): AfterCaptureMode {
  if (value === 'editor' || value === 'clipboard' || value === 'overlay')
    return value;
  return AFTER_CAPTURE_DEFAULT;
}

/** 从浮层/截图后打开编辑器时的窗口位置 */
export type EditorPlacement = 'center' | 'inplace';

export const EDITOR_PLACEMENT_KEY = 'editor_placement';
export const EDITOR_PLACEMENT_DEFAULT: EditorPlacement = 'center';

export function parseEditorPlacement(value: string | null | undefined): EditorPlacement {
  if (value === 'inplace' || value === 'center')
    return value;
  return EDITOR_PLACEMENT_DEFAULT;
}
