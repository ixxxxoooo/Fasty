// @author ixxxxoooo
/** 内置浏览器 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const ubrowserApi: Record<string, ApiDefinition> = {
  'ubrowser.open': {
    invoke: 'ubrowser_open',
    mapArgs: (url: string, options?: unknown) => ({ url, options }),
  },
  'ubrowser.navigate': {
    invoke: 'ubrowser_navigate',
    mapArgs: (id: string, url: string) => ({ id, url }),
  },
  'ubrowser.close': {
    invoke: 'ubrowser_close',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.setSize': {
    invoke: 'ubrowser_set_size',
    mapArgs: (id: string, width: number, height: number) => ({ id, width, height }),
  },
  'ubrowser.eval': {
    invoke: 'ubrowser_eval',
    mapArgs: (id: string, script: string) => ({ id, script }),
  },
  'ubrowser.show': {
    invoke: 'ubrowser_show',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.hide': {
    invoke: 'ubrowser_hide',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.list': {
    invoke: 'ubrowser_list',
    mapArgs: () => ({}),
  },
  'ubrowser.setAlwaysOnTop': {
    invoke: 'ubrowser_set_always_on_top',
    mapArgs: (id: string, flag: boolean) => ({ id, flag }),
  },
};

export const ubrowserSdkMethods: SdkMethodMeta[] = [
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
