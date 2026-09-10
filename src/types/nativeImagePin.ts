// @author ixxxxoooo
export interface NativePinAnchor {
  x: number
  y: number
  width: number
  height: number
}
export interface NativeImagePinOptions {
  path: string
  /** 相对来源窗口内容区域的逻辑坐标，避免多屏 DPR 换算漂移。 */
  anchor?: NativePinAnchor
}
