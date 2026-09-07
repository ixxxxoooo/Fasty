// @author ixxxxoooo
/** 窗口 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const windowApi: Record<string, ApiDefinition> = {
  showMainWindow: {
    invoke: 'show_main_window',
    mapArgs: () => ({}),
  },
  hideMainWindow: {
    invoke: 'hide_window',
    mapArgs: () => ({}),
  },
  setWindowSize: {
    invoke: 'set_window_size',
    mapArgs: (width: number, height: number) => ({ width, height }),
  },
  setWindowAlwaysOnTop: {
    invoke: 'set_window_always_on_top',
    mapArgs: (flag: boolean) => ({ flag }),
  },
  getWindowType: {
    invoke: 'get_window_type',
    mapArgs: () => ({}),
  },
  showOpenDialog: {
    invoke: 'show_open_dialog',
    mapArgs: (options?: unknown) => ({ options: options ?? {} }),
  },
  showSaveDialog: {
    invoke: 'show_save_dialog',
    mapArgs: (options?: unknown) => ({ options: options ?? {} }),
  },
  isDarkMode: {
    invoke: 'is_dark_mode',
    mapArgs: () => ({}),
  },
  setExpendHeight: {
    invoke: 'set_expend_height',
    mapArgs: (height: number) => ({ height }),
  },
};

export const windowSdkMethods: SdkMethodMeta[] = [
  { method: 'showMainWindow', path: 'showMainWindow', params: [] },
  { method: 'hideMainWindow', path: 'hideMainWindow', params: [] },
  { method: 'setWindowSize', path: 'setWindowSize', params: ['width', 'height'] },
  { method: 'setWindowAlwaysOnTop', path: 'setWindowAlwaysOnTop', params: ['flag'] },
  { method: 'getWindowType', path: 'getWindowType', params: [] },
  { method: 'showOpenDialog', path: 'showOpenDialog', params: ['options'] },
  { method: 'showSaveDialog', path: 'showSaveDialog', params: ['options'] },
  { method: 'isDarkMode', path: 'isDarkMode', params: [] },
  { method: 'setExpendHeight', path: 'setExpendHeight', params: ['height'] },
];
