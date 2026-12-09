// @author ixxxxoooo
/** 截图捕获与历史 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const screenshotApi: Record<string, ApiDefinition> = {
  'screenshot.captureArea': {
    invoke: 'capture_area',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (present?: boolean) => ({ present }),
  },
  'screenshot.captureFullscreen': {
    invoke: 'capture_fullscreen',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (present?: boolean) => ({ present }),
  },
  'screenshot.captureWindow': {
    invoke: 'capture_window',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (present?: boolean) => ({ present }),
  },
  'screenshot.getHistory': {
    invoke: 'get_screenshot_history',
    permission: 'screen.capture',
    mapArgs: (limit?: number) => ({ limit }),
  },
  'screenshot.delete': {
    invoke: 'delete_screenshot',
    permission: 'screen.capture',
    mapArgs: (id: string) => ({ id }),
  },
  'screenshot.openEditor': {
    invoke: 'open_screenshot_editor',
    permission: 'screen.capture',
    mapArgs: (
      path: string,
      width?: number,
      height?: number,
      originX?: number,
      originY?: number,
      originW?: number,
      originH?: number,
    ) => ({
      path,
      width,
      height,
      origin_x: originX,
      origin_y: originY,
      origin_w: originW,
      origin_h: originH,
    }),
  },
};

export const screenshotSdkMethods: SdkMethodMeta[] = [
  { method: 'screenshot.captureArea', path: 'screenshot.captureArea', params: ['present'] },
  { method: 'screenshot.captureFullscreen', path: 'screenshot.captureFullscreen', params: ['present'] },
  { method: 'screenshot.captureWindow', path: 'screenshot.captureWindow', params: ['present'] },
  { method: 'screenshot.getHistory', path: 'screenshot.getHistory', params: ['limit'] },
  { method: 'screenshot.delete', path: 'screenshot.delete', params: ['id'] },
  {
    method: 'screenshot.openEditor',
    path: 'screenshot.openEditor',
    params: ['path', 'width', 'height', 'originX', 'originY', 'originW', 'originH'],
  },
];
