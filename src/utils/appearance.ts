// @author ixxxxoooo
// 外观属性应用：设计方向 / 插件图标风格 / 动画档位（写入 <html data-*>）。
// 切换瞬间冻结过渡，让所有元素一次性落到新样式，避免「有的在动有的不动」造成的抖动。

/** 插件图标风格：极简扁平（默认）/ 现代鲜明 / 原生质感 */
export type IconStyle = 'minimal' | 'vivid' | 'native';

/** 设计方向：原生质感（默认，贴近 macOS）/ 极简扁平 / 现代鲜明 */
export type DesignDirection = 'native' | 'minimal' | 'vivid';

/** 动画档位：无动效 / 柔和 / 丰富（默认） */
export type MotionMode = 'off' | 'subtle' | 'rich';

export const ICON_STYLE_VALUES: readonly IconStyle[] = ['minimal', 'vivid', 'native'];
export const DESIGN_VALUES: readonly DesignDirection[] = ['native', 'minimal', 'vivid'];
export const MOTION_VALUES: readonly MotionMode[] = ['off', 'subtle', 'rich'];

export const DEFAULT_DESIGN: DesignDirection = 'native';
export const DEFAULT_ICON_STYLE: IconStyle = 'minimal';
export const DEFAULT_MOTION: MotionMode = 'rich';

/** 冻结过渡的属性名（与 appearance.css 保持一致） */
const SWITCHING_ATTR = 'data-switching';

let freezeFrame = 0;

/** 类型守卫：是否合法图标风格 */
export function isIconStyle(value: unknown): value is IconStyle {
  return typeof value === 'string' && (ICON_STYLE_VALUES as readonly string[]).includes(value);
}

/** 类型守卫：是否合法设计方向 */
export function isDesignDirection(value: unknown): value is DesignDirection {
  return typeof value === 'string' && (DESIGN_VALUES as readonly string[]).includes(value);
}

/** 类型守卫：是否合法动画档位 */
export function isMotionMode(value: unknown): value is MotionMode {
  return typeof value === 'string' && (MOTION_VALUES as readonly string[]).includes(value);
}

/** 冻结过渡两帧：先让新样式整体生效，再恢复过渡 */
function freezeTransitions(root: HTMLElement): void {
  root.setAttribute(SWITCHING_ATTR, '');
  cancelAnimationFrame(freezeFrame);
  freezeFrame = requestAnimationFrame(() => {
    freezeFrame = requestAnimationFrame(() => root.removeAttribute(SWITCHING_ATTR));
  });
}

/**
 * 应用插件图标风格
 * @param style 图标风格
 * @param freeze 是否冻结过渡（首屏同步应用时无需冻结）
 */
export function applyIconStyle(style: IconStyle, freeze = true): void {
  const root = document.documentElement;
  if (root.dataset.icons === style)
    return;
  if (freeze)
    freezeTransitions(root);
  root.dataset.icons = style;
}

/**
 * 应用设计方向（圆角 / 选中态 / 卡片 / 标题字重等整体气质，见 design.css）
 * @param design 设计方向
 * @param freeze 是否冻结过渡
 */
export function applyDesign(design: DesignDirection, freeze = true): void {
  const root = document.documentElement;
  if (root.dataset.design === design)
    return;
  if (freeze)
    freezeTransitions(root);
  root.dataset.design = design;
}

/**
 * 应用动画档位
 * @param mode 动画档位
 * @param freeze 是否冻结过渡
 */
export function applyMotion(mode: MotionMode, freeze = true): void {
  const root = document.documentElement;
  if (root.dataset.motion === mode)
    return;
  if (freeze)
    freezeTransitions(root);
  root.dataset.motion = mode;
}
