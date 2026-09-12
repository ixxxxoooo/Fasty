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
