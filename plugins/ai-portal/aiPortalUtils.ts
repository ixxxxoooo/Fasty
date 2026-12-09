// @author ixxxxoooo
// AI 聚合入口：多窗口生命周期、登录态保活与悬浮胶囊注入（barrel re-export）

export { clearProviderSession } from './aiPortalSession';

export { ensureWindowSizeListener, loadSettings, saveSettings } from './aiPortalSettings';

export {
  checkAllWindowsActive,
  checkProviderWindowActive,
  focusProviderWindow,
  openProviderWindow,
  reloadProviderSession,
  setProviderAlwaysOnTop,
} from './aiPortalWindowManager';

export { generateCapsuleInjectionScript } from './capsuleInjectionScript';
