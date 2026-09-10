// @author ixxxxoooo
/** 插件通信 / 子输入框 / 后台任务 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const pluginApi: Record<string, ApiDefinition> = {
  redirect: {
    invoke: null,
    emitEvent: 'plugin-redirect',
    mapArgs: (target: string | [string, string], payload?: unknown) => {
      if (Array.isArray(target)) {
        return { pluginName: target[0], cmdLabel: target[1], payload };
      }
      return { pluginId: target, payload };
    },
  },
  setFeature: {
    invoke: null,
    emitEvent: 'feature-register',
    mapArgs: (feature: unknown) => feature as Record<string, unknown>,
  },
  removeFeature: {
    invoke: null,
    emitEvent: 'feature-unregister',
    mapArgs: (code: string) => ({ code }),
  },
  removeSubInput: {
    injectPluginId: true,
    invoke: null,
    emitEvent: 'sub-input-remove',
    mapArgs: () => ({}),
  },
  setSubInputValue: {
    injectPluginId: true,
    invoke: null,
    emitEvent: 'sub-input-set-value',
    mapArgs: (text: string) => ({ text }),
  },
  subInputFocus: {
    injectPluginId: true,
    invoke: null,
    emitEvent: 'sub-input-focus',
    mapArgs: () => ({}),
  },
  subInputBlur: {
    injectPluginId: true,
    invoke: null,
    emitEvent: 'sub-input-blur',
    mapArgs: () => ({}),
  },
  subInputSelect: {
    injectPluginId: true,
    invoke: null,
    emitEvent: 'sub-input-select',
    mapArgs: () => ({}),
  },
  registerBackgroundTask: {
    invoke: 'register_background_task',
    injectPluginId: true,
    mapArgs: (taskName: string, intervalMs: number, command: string) => ({ taskName, intervalMs, command }),
  },
  startBackgroundTasks: {
    invoke: 'start_background_tasks',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  stopBackgroundTasks: {
    invoke: 'stop_background_tasks',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
};

export const pluginSdkMethods: SdkMethodMeta[] = [
  { method: 'redirect', path: 'redirect', params: ['target', 'payload'] },
  { method: 'setFeature', path: 'setFeature', params: ['feature'] },
  { method: 'removeFeature', path: 'removeFeature', params: ['code'] },
  { method: 'removeSubInput', path: 'removeSubInput', params: [] },
  { method: 'setSubInputValue', path: 'setSubInputValue', params: ['text'] },
  { method: 'subInputFocus', path: 'subInputFocus', params: [] },
  { method: 'subInputBlur', path: 'subInputBlur', params: [] },
  { method: 'subInputSelect', path: 'subInputSelect', params: [] },
  { method: 'registerBackgroundTask', path: 'registerBackgroundTask', params: ['taskName', 'intervalMs', 'command'] },
  { method: 'startBackgroundTasks', path: 'startBackgroundTasks', params: [] },
  { method: 'stopBackgroundTasks', path: 'stopBackgroundTasks', params: [] },
];
