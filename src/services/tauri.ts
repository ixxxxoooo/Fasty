// @author ixxxxoooo
// Tauri 命令桥接层（barrel re-export）

export type { WordDefinition } from './tauri/tauri-background';

export {
  dictLookup,
  dictSearch,
  registerBackgroundTask,
  startBackgroundTasks,
  stopBackgroundTasks,
} from './tauri/tauri-background';

export {
  addClipboardEntry,
  clearClipboardHistory,
  deleteClipboardEntry,
  getClipboardFavorites,
  getClipboardHistory,
  searchClipboard,
  toggleClipboardFavorite,
  toggleClipboardPin,
  writeImageFileToClipboard,
  writeToClipboard,
} from './tauri/tauri-clipboard';

export {
  disablePlugin,
  enablePlugin,
  getDefaultPluginItems,
  getPluginBasePath,
  getPlugins,
  getRecentUsage,
  installThirdPartyPlugin,
  matchActiveWindow,
  matchContent,
  matchContentAll,
  matchFiles,
  matchImage,
  pickPluginDirectory,
  reinstallPlugin,
  uninstallPlugin,
} from './tauri/tauri-plugins';

export { getAppIcon, openApp, refreshApps, searchFiles, searchItems } from './tauri/tauri-search';

export { getAllSettings, setSetting } from './tauri/tauri-settings';

export type { AccessibilityStatus, SmartPreview } from './tauri/tauri-super-panel';
export {
  checkAccessibilityPermission,
  getAccessibilityStatus,
  getFinderSelection,
  getSuperPanelMiddleClickEnabled,
  getSuperPanelMouseEnabled,
  getSuperPanelMouseThreshold,
  openAccessibilitySettings,
  pasteAndReplaceText,
  requestAccessibilityPermission,
  setSuperPanelMiddleClickEnabled,
  setSuperPanelMouseEnabled,
  setSuperPanelMouseThreshold,
  simulatePaste,
  smartPreviewDetect,
  triggerSuperPanel,
} from './tauri/tauri-super-panel';

export type { UnitConvertResult } from './tauri/tauri-tools';
export {
  base64Decode,
  base64Encode,
  calculate,
  computeHash,
  convertUnits,
  formatJson,
  minifyJson,
  translateText,
} from './tauri/tauri-tools';
export {
  getActiveWindowInfo,
  getLauncherShortcut,
  getPluginShortcuts,
  getSelectedText,
  hideWindow,
  setLauncherShortcut,
  setPluginShortcut,
} from './tauri/tauri-window';
