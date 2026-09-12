// @author ixxxxoooo
// 截图编辑器类型定义

/** 标注工具类型 */
export type Tool
  = | 'select'
    | 'crop'
    | 'rect'
    | 'circle'
    | 'arrow'
    | 'line'
    | 'text'
    | 'pen'
    | 'mosaic'
    | 'eraser'
    | 'highlight'
    | 'step'
    | 'sticker';

/** 箭头样式：经典线 / 实心三角 / 渐粗（微信风） */
export type ArrowStyle = 'classic' | 'filled' | 'tapered';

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
  arrowStyle?: ArrowStyle
  /** 表情贴纸字符 */
  sticker?: string
}

/** 截图编辑器可用表情贴纸 */
export const SCREENSHOT_STICKERS = [
  '😀',
  '😂',
  '😍',
  '😎',
  '🤔',
  '😭',
  '😡',
  '👍',
  '👎',
  '👏',
  '❤️',
  '🔥',
  '✅',
  '❌',
  '⭐',
  '🎉',
  '👀',
  '💯',
  '🙏',
  '💪',
] as const;

export const DEFAULT_STICKER_SIZE = 48;
