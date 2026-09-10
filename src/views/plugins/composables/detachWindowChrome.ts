// @author ixxxxoooo
// 分离窗口外壳决策：异形挂件 vs 自绘矩形窗（阴影 / 缩放 / HudWindow）

import type { DetachConfig } from '@/types/plugin';

export interface DetachWindowChromeResolved {
  /** 是否为异形透明挂件（关闭系统阴影与 HudWindow） */
  isShapeWindow: boolean
  /** 是否允许缩放 */
  canResize: boolean
  /** 是否启用系统窗口阴影 */
  hasShadow: boolean
  /** HudWindow 圆角半径 */
  radius: number
  chrome: 'default' | 'compact' | 'none'
}

/**
 * 根据插件 detach 配置解析分离窗阴影与缩放策略。
 * chrome=none 且未显式 resizable=true → 异形挂件（桌宠）；
 * 显式 shadow/resizable（便签）→ 保留系统阴影与 HudWindow。
 */
export function resolveDetachWindowChrome(cfg?: DetachConfig | null): DetachWindowChromeResolved {
  const chrome = cfg?.chrome ?? 'default';
  const isShapeWindow = chrome === 'none' && cfg?.resizable !== true;
  const canResize = cfg?.resizable ?? !isShapeWindow;
  const hasShadow = cfg?.shadow ?? !isShapeWindow;
  const radius = chrome === 'compact' ? 10 : 12;
  return { isShapeWindow, canResize, hasShadow, radius, chrome };
}
