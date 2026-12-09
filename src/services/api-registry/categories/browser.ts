// @author ixxxxoooo
/** 内置浏览器 API (Fasty Browser) */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const browserApi: Record<string, ApiDefinition> = {
  'browser.open': {
    invoke: 'browser_open',
    permission: 'browser.execute',
    mapArgs: (url: string, options?: unknown) => ({ url, options }),
  },
  'browser.navigate': {
    invoke: 'browser_navigate',
    permission: 'browser.execute',
    mapArgs: (id: string, url: string) => ({ id, url }),
  },
  'browser.close': {
    invoke: 'browser_close',
    permission: 'browser.execute',
    mapArgs: (id: string) => ({ id }),
  },
  'browser.setSize': {
    invoke: 'browser_set_size',
    permission: 'browser.execute',
    mapArgs: (id: string, width: number, height: number) => ({ id, width, height }),
  },
  'browser.eval': {
    invoke: 'browser_eval',
    permission: 'browser.execute',
    mapArgs: (id: string, script: string) => ({ id, script }),
  },
  'browser.show': {
    invoke: 'browser_show',
    permission: 'browser.execute',
    mapArgs: (id: string) => ({ id }),
  },
  'browser.hide': {
    invoke: 'browser_hide',
    permission: 'browser.execute',
    mapArgs: (id: string) => ({ id }),
  },
  'browser.list': {
    invoke: 'browser_list',
    permission: 'browser.execute',
    mapArgs: () => ({}),
  },
  'browser.setAlwaysOnTop': {
    invoke: 'browser_set_always_on_top',
    permission: 'browser.execute',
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
];
