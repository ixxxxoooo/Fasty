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
