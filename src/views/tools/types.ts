// @author ixxxxoooo
// 截图编辑器类型定义

/** 标注工具类型 */
export type Tool = 'select' | 'rect' | 'circle' | 'arrow' | 'line' | 'text' | 'pen' | 'mosaic' | 'highlight' | 'step';

/** 马赛克/模糊模式 */
export type MosaicMode = 'block' | 'blur';

/** 选中图形包围盒手柄方位 */
export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** 标注图形（坐标基于原始图片像素坐标系） */
export interface DrawShape {
  /** 稳定唯一 ID（撤销/重做/选择定位用） */
  id?: number
  type: Tool
  x: number
  y: number
  x2?: number
  y2?: number
  color: string
  lineWidth: number
  text?: string
  points?: { x: number, y: number }[]
  fontSize?: number
  stepNumber?: number
  /** 矩形/椭圆填充色（空字符串 = 无填充） */
  fill?: string
  /** 填充透明度 0..1 */
  fillAlpha?: number
  /** 箭头头部尺寸系数 */
  arrowSize?: number
  /** 文字字体族 */
  fontFamily?: string
  /** 文字背景色（空字符串 = 无背景） */
  textBackground?: string
  /** 高亮透明度 0..1 */
  highlightAlpha?: number
  /** 马赛克/模糊模式 */
  mosaicMode?: MosaicMode
  /** 马赛克块大小 / 模糊半径 */
  mosaicBlockSize?: number
}
