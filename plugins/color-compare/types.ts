// @author ixxxxoooo
// 颜色对比插件 — 独立类型契约

/** 解析出的颜色数据 */
export interface ParsedColor {
  /** 原始输入片段 */
  source: string
  /** 归一化 HEX（#rrggbb，大写） */
  hex: string
  /** RGB 分量（0-255） */
  rgb: readonly [number, number, number]
  /** HSL 分量（h:0-360, s/l:0-100） */
  hsl: readonly [number, number, number]
  /** 透明度（0-1） */
  alpha: number
  /** 命中 CSS 颜色名（如 red），否则为 undefined */
  name?: string
}

/** WCAG 对比度等级 */
export type ContrastLevel = 'AAA' | 'AA' | 'AA_Large' | 'fail';

/** 两个颜色之间的对比度结果 */
export interface ContrastPair {
  /** 前景色（文字色） */
  foreground: ParsedColor
  /** 背景色 */
  background: ParsedColor
  /** WCAG 对比度比值 */
  ratio: number
  /** 对比度等级（normal 与 large 文本两套阈值取更高者） */
  level: ContrastLevel
}
