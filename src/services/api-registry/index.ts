// @author ixxxxoooo
/**
 * 插件 API 声明式注册表 — 唯一真相源（Single Source of Truth）
 *
 * 所有插件可调用的 API 在此统一定义：
 * - invoke 命令名
 * - 所需权限
 * - 参数映射规则
 * - 是否需要 pluginId 注入
 *
 * fasty-api.ts / plugin-bridge.ts / fasty-sdk.js 均从此注册表派生，
 * 新增 API 只需在 categories/ 对应类别文件中添加。
 */

import type { ApiDefinition, SdkMethodMeta } from './types';
import { aiApi, aiSdkMethods } from './categories/ai';
import { browserApi, browserSdkMethods } from './categories/browser';
import { clipboardApi, clipboardEnhancedSdkMethods, clipboardSdkMethods } from './categories/clipboard';
import { dbApi, dbSdkMethods } from './categories/db';
import { fsApi, fsEnhancedSdkMethods, fsSdkMethods } from './categories/fs';
import { hardwareApi, hardwareSdkMethods } from './categories/hardware';
import { imageApi, imageSdkMethods } from './categories/image';
import { inputApi, inputSdkMethods } from './categories/input';
import { mediaApi, mediaSdkMethods } from './categories/media';
import { networkApi, networkSdkMethods } from './categories/network';
import { pluginApi, pluginSdkMethods } from './categories/plugin';
import { pluginPerfApi, pluginPerfSdkMethods } from './categories/pluginPerf';
import { remindersApi, remindersSdkMethods } from './categories/reminders';
import { screenApi, screenSdkMethods } from './categories/screen';
import { screenshotApi, screenshotSdkMethods } from './categories/screenshot';
import { settingsApi, settingsSdkMethods } from './categories/settings';
import { shellApi, shellNotificationSdkMethods, shellSdkMethods } from './categories/shell';
import { shortcutsApi, shortcutsSdkMethods } from './categories/shortcuts';
import { streamApi, streamSdkMethods } from './categories/stream';
import { sysmonApi, sysmonSdkMethods } from './categories/sysmon';
import { systemControlApi, systemControlSdkMethods } from './categories/systemControl';
import { toolsApi, toolsSdkMethods } from './categories/tools';
import { webQuickApi, webQuickSdkMethods } from './categories/webQuick';
import { windowApi, windowSdkMethods } from './categories/window';

export { FORWARDED_EVENTS } from './events';
export type { ApiDefinition, SdkMethodMeta } from './types';

/**
 * 全局 API 注册表
 * key = SDK 调用方法名（同时也是 postMessage 桥接的 method 名）
 * value = 该 API 的完整规格
 */
export const API_REGISTRY: Record<string, ApiDefinition> = {
  ...dbApi,
  ...clipboardApi,
  ...shellApi,
  ...windowApi,
  ...inputApi,
  ...screenApi,
  ...fsApi,
  ...networkApi,
  ...pluginApi,
  ...remindersApi,
  ...toolsApi,
  ...hardwareApi,
  ...mediaApi,
  ...shortcutsApi,
  ...streamApi,
  ...imageApi,
  ...browserApi,
  ...pluginPerfApi,
  ...aiApi,
  ...sysmonApi,
  ...screenshotApi,
  ...webQuickApi,
  ...systemControlApi,
  ...settingsApi,
};

/**
 * SDK 方法元数据列表 — 描述 fasty-sdk.js 中每个方法的签名
 * 顺序即 SDK 对象中的定义顺序
 */
export const SDK_METHODS: SdkMethodMeta[] = [
  ...dbSdkMethods,
  ...clipboardSdkMethods,
  ...shellSdkMethods,
  ...windowSdkMethods,
  ...inputSdkMethods,
  ...screenSdkMethods,
  ...fsSdkMethods,
  ...networkSdkMethods,
  ...pluginSdkMethods,
  ...remindersSdkMethods,
  ...toolsSdkMethods,
  ...fsEnhancedSdkMethods,
  ...clipboardEnhancedSdkMethods,
  ...hardwareSdkMethods,
  ...shellNotificationSdkMethods,
  ...mediaSdkMethods,
  ...shortcutsSdkMethods,
  ...streamSdkMethods,
  ...imageSdkMethods,
  ...browserSdkMethods,
  ...pluginPerfSdkMethods,
  ...aiSdkMethods,
  ...sysmonSdkMethods,
  ...screenshotSdkMethods,
  ...webQuickSdkMethods,
  ...systemControlSdkMethods,
  ...settingsSdkMethods,
];
