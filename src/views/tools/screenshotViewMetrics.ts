// @author ixxxxoooo
// 截图编辑器视图度量 — 统一「原图像素 / 设备像素比 / 容器 / 缩放」之间的坐标换算契约
//
// 术语：
// - 原图像素（imgW/imgH）：截图文件的物理像素尺寸；
// - 逻辑尺寸（base）：原图像素 ÷ DPR，即 CSS 像素下 1:1 的显示尺寸；
// - 适配比例（fit）：把逻辑尺寸缩小到刚好放入容器；
// - 显示尺寸（display）：逻辑尺寸 × 适配比例 × 用户缩放。

/** 容器内边距（CSS 像素），为画布四周留白 */
export const FIT_PADDING = 20;
/** 容器最小可用边长，避免容器尚未布局时算出 0 */
export const MIN_CONTAINER_SIZE = 10;
/** 适配比例下限 */
export const MIN_FIT_SCALE = 0.01;
/** 用户缩放范围 */
export const MIN_USER_SCALE = 0.1;
export const MAX_USER_SCALE = 8;

export interface ViewSize {
  width: number
  height: number
}

/** 归一化设备像素比：非法值回退为 1，避免除零与 NaN 传播 */
export function sanitizeDpr(dpr: number): number {
  return Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
}

/** 原图像素 → 逻辑尺寸（CSS 像素） */
export function computeBaseSize(imgW: number, imgH: number, dpr: number): ViewSize {
  const ratio = sanitizeDpr(dpr);
  return {
    width: imgW > 0 ? imgW / ratio : 0,
    height: imgH > 0 ? imgH / ratio : 0,
  };
}

/** 计算适配比例：不放大（上限 1），并保证下限 */
export function computeFitScale(base: ViewSize, container: ViewSize): number {
  if (base.width <= 0 || base.height <= 0)
    return 1;
  const cw = Math.max(MIN_CONTAINER_SIZE, container.width - FIT_PADDING);
  const ch = Math.max(MIN_CONTAINER_SIZE, container.height - FIT_PADDING);
  return Math.max(MIN_FIT_SCALE, Math.min(cw / base.width, ch / base.height, 1));
}

/** 计算最终显示尺寸（取整到整数 CSS 像素） */
export function computeDisplaySize(base: ViewSize, fitScale: number, userScale: number): ViewSize {
  return {
    width: Math.round(base.width * fitScale * userScale),
    height: Math.round(base.height * fitScale * userScale),
  };
}

/** 限制用户缩放范围 */
export function clampUserScale(scale: number): number {
  return Math.max(MIN_USER_SCALE, Math.min(MAX_USER_SCALE, scale));
}

/** 画布后备缓冲像素尺寸（显示尺寸 × DPR） */
export function computePixelSize(display: ViewSize, dpr: number): ViewSize {
  const ratio = sanitizeDpr(dpr);
  return {
    width: Math.round(display.width * ratio),
    height: Math.round(display.height * ratio),
  };
}
