// @author ixxxxoooo
// 截图选择层 — 选区逻辑坐标 → 物理裁切区域换算

export interface RectLogical {
  l: number
  t: number
  w: number
  h: number
}

export interface CropRegion {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 将窗口内的逻辑选区换算为冻结图上的物理裁切区域（含越界夹紧）。
 *
 * @param rect  逻辑像素选区（已排序）
 * @param naturalW  冻结图物理宽度
 * @param naturalH  冻结图物理高度
 * @param viewportW  选择层窗口逻辑宽度
 * @param viewportH  选择层窗口逻辑高度
 */
export function computeCropRegion(
  rect: RectLogical,
  naturalW: number,
  naturalH: number,
  viewportW: number,
  viewportH: number,
): CropRegion {
  const sx = naturalW / Math.max(1, viewportW);
  const sy = naturalH / Math.max(1, viewportH);
  const x = Math.max(0, Math.min(Math.round(rect.l * sx), naturalW));
  const y = Math.max(0, Math.min(Math.round(rect.t * sy), naturalH));
  const width = Math.max(1, Math.min(Math.round(rect.w * sx), naturalW - x));
  const height = Math.max(1, Math.min(Math.round(rect.h * sy), naturalH - y));
  return { x, y, width, height };
}
