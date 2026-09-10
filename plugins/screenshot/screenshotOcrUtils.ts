// @author ixxxxoooo
// 截图插件 OCR 面板尺寸工具

/** OCR 面板默认宽度 */
export const OCR_PANEL_DEFAULT_W = 280;
/** OCR 面板最小宽度 */
export const OCR_PANEL_MIN_W = 180;
/** OCR 面板最大宽度 */
export const OCR_PANEL_MAX_W = 480;

/**
 * 将 OCR 面板宽度限制在合法区间
 */
export function clampOcrPanelWidth(width: number): number {
  if (!Number.isFinite(width))
    return OCR_PANEL_DEFAULT_W;
  return Math.min(OCR_PANEL_MAX_W, Math.max(OCR_PANEL_MIN_W, Math.round(width)));
}
