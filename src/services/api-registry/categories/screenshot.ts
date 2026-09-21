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
    mapArgs: (limit?: number) => ({ limit }),
  },
  'screenshot.pruneHistory': {
    invoke: 'prune_screenshot_history',
    mapArgs: (days: number) => ({ days }),
  },
  'screenshot.delete': {
    invoke: 'delete_screenshot',
    mapArgs: (id: string) => ({ id }),
  },
  'screenshot.annotateImage': {
    invoke: 'annotate_screenshot_image',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (path: string, outputPath?: string) => ({
      path,
      output_path: outputPath,
    }),
  },
};

export const screenshotSdkMethods: SdkMethodMeta[] = [
  { method: 'screenshot.captureArea', path: 'screenshot.captureArea', params: ['present'] },
  { method: 'screenshot.captureFullscreen', path: 'screenshot.captureFullscreen', params: ['present'] },
  { method: 'screenshot.captureWindow', path: 'screenshot.captureWindow', params: ['present'] },
  { method: 'screenshot.getHistory', path: 'screenshot.getHistory', params: ['limit'] },
  { method: 'screenshot.pruneHistory', path: 'screenshot.pruneHistory', params: ['days'] },
  { method: 'screenshot.delete', path: 'screenshot.delete', params: ['id'] },
  { method: 'screenshot.annotateImage', path: 'screenshot.annotateImage', params: ['path', 'outputPath'] },
];
