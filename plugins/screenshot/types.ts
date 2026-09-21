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
  /** Cocoa 屏幕坐标：内容左下角 X（点），用于浮窗飞入动画 */
  origin_x?: number
  origin_y?: number
  origin_w?: number
  origin_h?: number
}

/** 截图完成后的默认行为：浮窗卡片 / 仅复制 */
export type AfterCaptureMode = 'overlay' | 'clipboard';

export const AFTER_CAPTURE_KEY = 'after_capture';
export const AFTER_CAPTURE_DEFAULT: AfterCaptureMode = 'overlay';

export function parseAfterCaptureMode(value: string | null | undefined): AfterCaptureMode {
  if (value === 'clipboard' || value === 'overlay')
    return value;
  return AFTER_CAPTURE_DEFAULT;
}
