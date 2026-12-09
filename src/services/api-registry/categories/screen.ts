// @author ixxxxoooo
/** 屏幕 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const screenApi: Record<string, ApiDefinition> = {
  getPrimaryDisplay: {
    invoke: 'get_primary_display',
    permission: 'screen',
    mapArgs: () => ({}),
  },
  getAllDisplays: {
    invoke: 'get_all_displays',
    permission: 'screen',
    mapArgs: () => ({}),
  },
  getCursorPosition: {
    invoke: 'get_cursor_position',
    permission: 'context.read',
    mapArgs: () => ({}),
  },
  screenCapture: {
    invoke: 'screen_capture',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (savePath?: string) => ({ savePath }),
  },
  screenColorPick: {
    invoke: 'screen_color_pick',
    permission: 'screen',
    mapArgs: () => ({}),
  },
};

export const screenSdkMethods: SdkMethodMeta[] = [
  { method: 'getPrimaryDisplay', path: 'getPrimaryDisplay', params: [] },
  { method: 'getAllDisplays', path: 'getAllDisplays', params: [] },
  { method: 'getCursorPosition', path: 'getCursorPosition', params: [] },
  { method: 'screenCapture', path: 'screenCapture', params: ['savePath'] },
  { method: 'screenColorPick', path: 'screenColorPick', params: [] },
];
