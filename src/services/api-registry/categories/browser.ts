// @author ixxxxoooo
/** 内置浏览器 API (Fasty Browser) */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const browserApi: Record<string, ApiDefinition> = {
  'browser.open': {
    invoke: 'browser_open',
    mapArgs: (url: string, options?: unknown) => ({ url, options }),
  },
  'browser.navigate': {
    invoke: 'browser_navigate',
    mapArgs: (id: string, url: string) => ({ id, url }),
  },
  'browser.close': {
    invoke: 'browser_close',
    mapArgs: (id: string) => ({ id }),
  },
  'browser.setSize': {
    invoke: 'browser_set_size',
    mapArgs: (id: string, width: number, height: number) => ({ id, width, height }),
  },
  'browser.eval': {
    invoke: 'browser_eval',
    mapArgs: (id: string, script: string) => ({ id, script }),
  },
  'browser.show': {
    invoke: 'browser_show',
    mapArgs: (id: string) => ({ id }),
  },
  'browser.hide': {
    invoke: 'browser_hide',
    mapArgs: (id: string) => ({ id }),
  },
  'browser.list': {
    invoke: 'browser_list',
    mapArgs: () => ({}),
  },
  'browser.setAlwaysOnTop': {
    invoke: 'browser_set_always_on_top',
    mapArgs: (id: string, flag: boolean) => ({ id, flag }),
  },
  // 兼容旧版 ubrowser.* 权限前缀调用
  'ubrowser.open': {
    invoke: 'browser_open',
    mapArgs: (url: string, options?: unknown) => ({ url, options }),
  },
  'ubrowser.navigate': {
    invoke: 'browser_navigate',
    mapArgs: (id: string, url: string) => ({ id, url }),
  },
  'ubrowser.close': {
    invoke: 'browser_close',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.setSize': {
    invoke: 'browser_set_size',
    mapArgs: (id: string, width: number, height: number) => ({ id, width, height }),
  },
  'ubrowser.eval': {
    invoke: 'browser_eval',
    mapArgs: (id: string, script: string) => ({ id, script }),
  },
  'ubrowser.show': {
    invoke: 'browser_show',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.hide': {
    invoke: 'browser_hide',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.list': {
    invoke: 'browser_list',
    mapArgs: () => ({}),
  },
  'ubrowser.setAlwaysOnTop': {
    invoke: 'browser_set_always_on_top',
    mapArgs: (id: string, flag: boolean) => ({ id, flag }),
  },
};

export const browserSdkMethods: SdkMethodMeta[] = [
  { method: 'browser.open', path: 'browser.open', params: ['url', 'options'] },
  { method: 'browser.navigate', path: 'browser.navigate', params: ['id', 'url'] },
  { method: 'browser.close', path: 'browser.close', params: ['id'] },
  { method: 'browser.setSize', path: 'browser.setSize', params: ['id', 'width', 'height'] },
  { method: 'browser.eval', path: 'browser.eval', params: ['id', 'script'] },
  { method: 'browser.show', path: 'browser.show', params: ['id'] },
  { method: 'browser.hide', path: 'browser.hide', params: ['id'] },
  { method: 'browser.list', path: 'browser.list', params: [] },
  { method: 'browser.setAlwaysOnTop', path: 'browser.setAlwaysOnTop', params: ['id', 'flag'] },
  // 兼容旧版 ubrowser SDK
  { method: 'ubrowser.open', path: 'ubrowser.open', params: ['url', 'options'] },
  { method: 'ubrowser.navigate', path: 'ubrowser.navigate', params: ['id', 'url'] },
  { method: 'ubrowser.close', path: 'ubrowser.close', params: ['id'] },
  { method: 'ubrowser.setSize', path: 'ubrowser.setSize', params: ['id', 'width', 'height'] },
  { method: 'ubrowser.eval', path: 'ubrowser.eval', params: ['id', 'script'] },
  { method: 'ubrowser.show', path: 'ubrowser.show', params: ['id'] },
  { method: 'ubrowser.hide', path: 'ubrowser.hide', params: ['id'] },
  { method: 'ubrowser.list', path: 'ubrowser.list', params: [] },
  { method: 'ubrowser.setAlwaysOnTop', path: 'ubrowser.setAlwaysOnTop', params: ['id', 'flag'] },
];

/** 兼容导出 */
export const ubrowserApi = browserApi;
export const ubrowserSdkMethods = browserSdkMethods;
