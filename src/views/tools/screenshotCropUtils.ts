// @author ixxxxoooo
// 截图编辑器 — 裁剪矩形规范化与校验

/** 最小裁剪边长（原图像素） */
export const MIN_CROP_SIZE_PX = 8;

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 将拖拽起止点规范为落在图像内的裁剪矩形；过小返回 null。
 */
export function normalizeCropRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  imgW: number,
  imgH: number,
): CropRect | null {
  if (imgW < MIN_CROP_SIZE_PX || imgH < MIN_CROP_SIZE_PX)
    return null;

  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const right = Math.max(x1, x2);
  const bottom = Math.max(y1, y2);

  const x = Math.max(0, Math.min(imgW, left));
  const y = Math.max(0, Math.min(imgH, top));
  const xEnd = Math.max(0, Math.min(imgW, right));
  const yEnd = Math.max(0, Math.min(imgH, bottom));

  const width = Math.floor(xEnd - x);
  const height = Math.floor(yEnd - y);
  const ix = Math.floor(x);
  const iy = Math.floor(y);

  if (width < MIN_CROP_SIZE_PX || height < MIN_CROP_SIZE_PX)
    return null;

  return { x: ix, y: iy, width, height };
}
