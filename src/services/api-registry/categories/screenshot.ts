// @author ixxxxoooo
/** 截图 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const screenshotApi: Record<string, ApiDefinition> = {
  captureArea: {
    invoke: 'capture_area',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  captureFullscreen: {
    invoke: 'capture_fullscreen',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  captureWindow: {
    invoke: 'capture_window',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  startInteractiveCapture: {
    invoke: 'start_interactive_capture',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (mode: string) => ({ mode }),
  },
  confirmOverlayCapture: {
    invoke: 'confirm_overlay_capture',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (path: string, x: number, y: number, width: number, height: number) => ({
      path,
      x,
      y,
      width,
      height,
    }),
  },
  cancelOverlayCapture: {
    invoke: 'cancel_overlay_capture',
    permission: 'screen.capture',
    mapArgs: () => ({}),
  },
  getWindowFrames: {
    invoke: 'get_window_frames',
    permission: 'screen.capture',
    injectPluginId: true,
    mapArgs: (displayId: number) => ({ displayId }),
  },
  getImageDimensions: {
    invoke: 'get_image_dimensions',
    mapArgs: (path: string) => ({ path }),
  },
  readImageAsBase64: {
    invoke: 'read_image_as_base64',
    mapArgs: (path: string) => ({ path }),
  },
  saveBase64Image: {
    invoke: 'save_base64_image',
    mapArgs: (data: string, path: string) => ({ data, path }),
  },
  copyImageToClipboard: {
    invoke: 'copy_image_to_clipboard',
    permission: 'clipboard.write',
    mapArgs: (data: string) => ({ data }),
  },
  getScreenshotHistory: {
    invoke: 'get_screenshot_history',
    mapArgs: (limit?: number) => ({ limit }),
  },
  deleteScreenshot: {
    invoke: 'delete_screenshot',
    mapArgs: (id: string) => ({ id }),
  },
  openScreenshotEditor: {
    invoke: 'open_screenshot_editor',
    mapArgs: (path: string, width?: number, height?: number) => ({ path, width, height }),
  },
};

export const screenshotSdkMethods: SdkMethodMeta[] = [
  { method: 'captureArea', path: 'captureArea', params: [] },
  { method: 'captureFullscreen', path: 'captureFullscreen', params: [] },
  { method: 'captureWindow', path: 'captureWindow', params: [] },
  { method: 'startInteractiveCapture', path: 'startInteractiveCapture', params: ['mode'] },
  {
    method: 'confirmOverlayCapture',
    path: 'confirmOverlayCapture',
    params: ['path', 'x', 'y', 'width', 'height'],
  },
  { method: 'cancelOverlayCapture', path: 'cancelOverlayCapture', params: [] },
  { method: 'getWindowFrames', path: 'getWindowFrames', params: ['displayId'] },
  { method: 'getImageDimensions', path: 'getImageDimensions', params: ['path'] },
  { method: 'readImageAsBase64', path: 'readImageAsBase64', params: ['path'] },
  { method: 'saveBase64Image', path: 'saveBase64Image', params: ['data', 'path'] },
  { method: 'copyImageToClipboard', path: 'copyImageToClipboard', params: ['data'] },
  { method: 'getScreenshotHistory', path: 'getScreenshotHistory', params: ['limit'] },
  { method: 'deleteScreenshot', path: 'deleteScreenshot', params: ['id'] },
  { method: 'openScreenshotEditor', path: 'openScreenshotEditor', params: ['path', 'width', 'height'] },
];
