// @author ixxxxoooo
// 截图编辑器类型定义

/** 标注工具类型 */
export type Tool = 'select' | 'rect' | 'circle' | 'arrow' | 'line' | 'text' | 'pen' | 'mosaic' | 'highlight' | 'step';

/** 标注图形（坐标基于原始图片像素坐标系） */
export interface DrawShape {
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
}
