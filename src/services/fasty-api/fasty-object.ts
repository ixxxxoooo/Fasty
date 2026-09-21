// @author ixxxxoooo
/**
 * Fasty 统一插件 API 对象组装
 *
 * 类似 uTools 的 `utools` 全局对象，所有插件通过此对象调用系统级能力。
 * 大部分方法从 api-registry.ts 自动生成，少数签名特殊的方法手写保留。
 */

import type { PluginDatabase } from './database';
import type { NativeImagePinOptions } from '@/types/nativeImagePin';
import { convertFileSrc } from '@tauri-apps/api/core';
import { api } from './api-caller';
import { aiChatStream, registerTool } from './fasty-ai';
import {
  emitFastyEvent,
  onClipboardChange,
  onFastyEvent,
  onNotificationClick,
  onPluginDetach,
  onPluginEnter,
  onPluginOut,
  onPluginRedirect,
  onReminderFired,
  onScreenshotHistoryUpdated,
  onSettingChanged,
  onSpeedTestProgress,
  onThemeChanged,
  onWindowShown,
} from './fasty-events';
import { onMainPush, setSubInput } from './fasty-input';
import { getSetting, setSetting } from './fasty-settings';

/**
 * Fasty 统一插件 API 对象
 *
 * @example
 * ```typescript
 * import { fasty } from '@/services/fasty-api';
 *
 * // 打开文件
 * await fasty.shellOpenPath('/path/to/file');
 *
 * // 读取插件数据
 * const data = await fasty.db.get('config');
 *
 * // 发送 HTTP 请求
 * const resp = await fasty.httpRequest({ url: 'https://api.example.com' });
 * ```
 */
export const fasty = {
  // ─── 从注册表自动派生的 API ───

  // Shell / 系统
  shellOpenPath: api('shell.openPath'),
  shellShowInFolder: api('shell.showInFolder'),
  shellOpenUrl: api('shell.openUrl'),
  shellTrashItem: api('shell.trashItem'),
  shellBeep: api('shellBeep'),
  showNotification: api('showNotification'),
  getPath: api('getPath'),
  getFileIcon: api('getFileIcon'),
  getPlatform: api('getPlatform'),
  getAppVersion: api('getAppVersion'),
  readCurrentFolderPath: api('readCurrentFolderPath'),
  readCurrentBrowserUrl: api('readCurrentBrowserUrl'),

  // 窗口
  pinImage: api('pinImage') as (options: NativeImagePinOptions) => Promise<string>,
  closeImagePin: api('closeImagePin') as (id: string) => Promise<void>,
  showMainWindow: api('showMainWindow'),
  hideMainWindow: api('hideMainWindow'),
  setWindowSize: api('setWindowSize'),
  setWindowAlwaysOnTop: api('setWindowAlwaysOnTop'),
  getWindowType: api('getWindowType'),
  showOpenDialog: api('showOpenDialog'),
  showSaveDialog: api('showSaveDialog'),
  isDarkMode: api('isDarkMode'),
  setExpendHeight: api('setExpendHeight'),

  // 输入
  pasteText: api('pasteText'),
  pasteFile: api('pasteFile'),
  typeString: api('typeString'),
  simulatePaste: api('simulatePaste'),
  getAccessibilityStatus: api('getAccessibilityStatus'),
  requestAccessibilityPermission: api('requestAccessibilityPermission'),

  // 数据存储（嵌套对象）
  db: {
    put: api('db.put'),
    get: api('db.get'),
    remove: api('db.remove'),
    list: api('db.list'),
    clear: api('db.clear'),
  } as PluginDatabase,

  // 剪贴板（嵌套对象）
  clipboard: {
    getHistory: api('clipboard.getHistory'),
    getFavorites: api('clipboard.getFavorites'),
    write: api('clipboard.write'),
    search: api('clipboard.search'),
    add: api('clipboard.add'),
    remove: api('clipboard.remove'),
    clear: api('clipboard.clear'),
    togglePin: api('clipboard.togglePin'),
    toggleFavorite: api('clipboard.toggleFavorite'),
    readImage: api('clipboard.readImage'),
    copyImageData: api('clipboard.copyImageData'),
    writeImageFile: api('clipboard.writeImageFile'),
    onClipboardChange,
  },

  // 屏幕
  getPrimaryDisplay: api('getPrimaryDisplay'),
  getAllDisplays: api('getAllDisplays'),
  getCursorPosition: api('getCursorPosition'),
  screenCapture: api('screenCapture'),
  screenColorPick: api('screenColorPick'),

  // 文件系统（嵌套对象）
  fs: {
    readFile: api('fs.readFile'),
    writeFile: api('fs.writeFile'),
    readDir: api('fs.readDir'),
    fileExists: api('fs.fileExists'),
    fileMetadata: api('fs.fileMetadata'),
    rename: api('fs.rename'),
    copy: api('fs.copy'),
    delete: api('fs.delete'),
    mkdir: api('fs.mkdir'),
    writeBinary: api('fs.writeBinary'),
  },

  // 拖拽
  startDrag: api('startDrag'),

  // 插件间通信
  redirect: api('redirect'),
  setFeature: api('setFeature'),
  removeFeature: api('removeFeature'),

  // HTTP / 进程
  httpRequest: api('httpRequest'),
  execCommand: api('execCommand'),
  spawnProcess: api('spawnProcess'),
  killProcess: api('killProcess'),

  // 后台任务
  registerBackgroundTask: api('registerBackgroundTask'),
  startBackgroundTasks: api('startBackgroundTasks'),
  stopBackgroundTasks: api('stopBackgroundTasks'),

  // 通用定时提醒（插件注册，宿主到点通知）
  reminders: {
    schedule: api('reminders.schedule'),
    cancel: api('reminders.cancel'),
    list: api('reminders.list'),
  },

  // 工具 API
  tools: {
    formatJson: api('tools.formatJson'),
    base64Encode: api('tools.base64Encode'),
    base64Decode: api('tools.base64Decode'),
    computeHash: api('tools.computeHash'),
    dictLookup: api('tools.dictLookup'),
    dictSearch: api('tools.dictSearch'),
    minifyJson: api('tools.minifyJson'),
    calculate: api('tools.calculate'),
    translateText: api('tools.translateText'),
    convertUnits: api('tools.convertUnits'),
    unitCatalog: api('tools.unitCatalog'),
    convertAll: api('tools.convertAll'),
  },

  sysmon: {
    getSystemInfo: api('sysmon.getSystemInfo'),
    getProcesses: api('sysmon.getProcesses'),
    scanPorts: api('sysmon.scanPorts'),
    queryPort: api('sysmon.queryPort'),
    getListeningPorts: api('sysmon.getListeningPorts'),
    getLocalIps: api('sysmon.getLocalIps'),
    queryPublicIp: api('sysmon.queryPublicIp'),
    queryIp: api('sysmon.queryIp'),
  },

  screenshot: {
    captureArea: api('screenshot.captureArea'),
    captureFullscreen: api('screenshot.captureFullscreen'),
    captureWindow: api('screenshot.captureWindow'),
    getHistory: api('screenshot.getHistory'),
    pruneHistory: api('screenshot.pruneHistory'),
    delete: api('screenshot.delete'),
    annotateImage: api('screenshot.annotateImage'),
  },

  webQuick: {
    sync: api('webQuick.sync'),
    run: api('webQuick.run'),
  },

  systemControl: {
    sync: api('systemControl.sync'),
    openAutomationSettings: api('systemControl.openAutomationSettings'),
  },

  executeMainHide: api('plugin.executeMainHide'),

  settings: {
    get: getSetting,
    set: setSetting,
  },

  // ─── v11 新增底层能力 ───

  // 系统硬件信息
  getDiskInfo: api('getDiskInfo'),
  getBatteryInfo: api('getBatteryInfo'),

  // 通知增强
  showNotificationWithId: api('showNotificationWithId'),

  // TTS 朗读
  tts: {
    speak: api('tts.speak'),
    stop: api('tts.stop'),
    getVoices: api('tts.getVoices'),
  },

  // OCR 文字识别
  ocr: {
    recognize: api('ocr.recognize'),
  },

  // 插件级全局快捷键
  registerGlobalShortcut: api('registerGlobalShortcut'),
  unregisterGlobalShortcut: api('unregisterGlobalShortcut'),

  // WebSocket
  ws: {
    connect: api('ws.connect'),
    send: api('ws.send'),
    close: api('ws.close'),
  },

  // SSE
  sse: {
    connect: api('sse.connect'),
    close: api('sse.close'),
  },

  // 流式命令
  streamCommand: api('streamCommand'),
  streamCommandKill: api('streamCommandKill'),

  // 下载管理
  download: {
    file: api('download.file'),
    pause: api('download.pause'),
    resume: api('download.resume'),
    cancel: api('download.cancel'),
  },

  // 测速（流式下载/上传测带宽）
  speedTest: {
    download: api('speedTest.download'),
    upload: api('speedTest.upload'),
  },

  // 图片处理
  image: {
    store: api('image.store'),
    copyFile: api('image.copyFile'),
    saveFile: api('image.saveFile'),
    getInfo: api('image.getInfo'),
    resize: api('image.resize'),
    crop: api('image.crop'),
    rotate: api('image.rotate'),
    flip: api('image.flip'),
    convert: api('image.convert'),
    watermark: api('image.watermark'),
    adjust: api('image.adjust'),
    blur: api('image.blur'),
    grayscale: api('image.grayscale'),
    getDimensions: api('image.getDimensions'),
  },

  // 内置浏览器（Fasty Browser）
  browser: {
    open: api('browser.open'),
    navigate: api('browser.navigate'),
    close: api('browser.close'),
    setSize: api('browser.setSize'),
    eval: api('browser.eval'),
    show: api('browser.show'),
    hide: api('browser.hide'),
    list: api('browser.list'),
    setAlwaysOnTop: api('browser.setAlwaysOnTop'),
  },

  // 插件性能监控
  pluginPerf: {
    getSnapshot: api('pluginPerf.getSnapshot'),
    listWindows: api('pluginPerf.listWindows'),
    closeWindow: api('pluginPerf.closeWindow'),
  },

  // ─── 特殊方法（手写保留） ───

  // 子输入框
  setSubInput,
  removeSubInput: api('removeSubInput'),
  setSubInputValue: api('setSubInputValue'),
  subInputFocus: api('subInputFocus'),
  subInputBlur: api('subInputBlur'),
  subInputSelect: api('subInputSelect'),

  // 搜索框推送
  onMainPush,

  // AI
  ai: {
    /** 非流式 AI 对话 */
    chat: api('ai.chat'),
    /** 流式 AI 对话（回调逐 chunk 返回） */
    chatStream: aiChatStream,
    /** 获取可用模型列表 */
    getModels: api('ai.getModels'),
    /** 获取 AI 配置（脱敏） */
    getConfig: api('ai.getConfig'),
    /** 中止流式请求 */
    abort: api('ai.abort'),
    /** AI 绘画（图像生成） */
    imageGenerate: api('ai.imageGenerate'),
  },
  registerTool,

  // 事件监听
  onPluginEnter,
  onPluginOut,
  onPluginDetach,
  onThemeChanged,
  onClipboardChange,
  onPluginRedirect,
  onNotificationClick,
  onReminderFired,
  onSpeedTestProgress,
  onWindowShown,
  onSettingChanged,
  onScreenshotHistoryUpdated,
  onFastyEvent,
  emitFastyEvent,

  /** 将本地文件路径转为 Webview 可加载的 asset URL */
  convertFileSrc: (path: string): string => convertFileSrc(path),
};
