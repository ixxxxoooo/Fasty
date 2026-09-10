// @author ixxxxoooo
// 截图捕获、编辑器窗口与钉住操作

import type { CaptureResult, ScreenshotRecord } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { createPreparedWindow, waitForPreparedWindow } from '@/utils/windowPresentation';

export interface UseScreenshotCaptureOptions {
  loadHistory: () => Promise<void>
}

export function useScreenshotCapture(options: UseScreenshotCaptureOptions) {
  const { loadHistory } = options;
  const isCapturing = ref(false);

  async function doCapture(mode: 'area' | 'fullscreen' | 'window'): Promise<void> {
    isCapturing.value = true;
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      await win.hide();
      // 等待窗口真正不可见（最多 500ms），避免固定延迟竞态
      const deadline = Date.now() + 500;
      while (Date.now() < deadline) {
        const visible = await win.isVisible().catch(() => false);
        if (!visible)
          break;
        await new Promise(r => setTimeout(r, 16));
      }

      const cmd = mode === 'area' ? 'capture_area' : mode === 'fullscreen' ? 'capture_fullscreen' : 'capture_window';
      const res = await invoke<CaptureResult>(cmd);
      await openEditorWindow(res.path, res.width, res.height);
    }
    catch (e: unknown) {
      if (!String(e).includes('取消'))
        logger.error('screenshot', `${mode}截图失败`, e);
      try {
        const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
        await getCurrentWebviewWindow().show();
      }
      catch (restoreErr) {
        logger.warn('screenshot', '恢复窗口显示失败', restoreErr);
      }
    }
    finally {
      isCapturing.value = false;
    }
  }

  /** 打开编辑器窗口 — 统一走 Rust 权威路径 */
  async function openEditorWindow(filePath: string, imgWidth?: number, imgHeight?: number): Promise<void> {
    try {
      await waitForPreparedWindow(() =>
        invoke<string>('open_screenshot_editor', {
          path: filePath,
          width: imgWidth ?? 0,
          height: imgHeight ?? 0,
        }),
      );
    }
    catch (e) {
      logger.error('screenshot', '创建编辑器窗口失败', e);
      throw e;
    }
  }

  function openInEditor(record: ScreenshotRecord): void {
    void openEditorWindow(record.path, record.width, record.height).catch(error =>
      logger.warn('screenshot', '打开历史截图失败', error),
    );
  }

  /** 钉住历史中的截图到桌面 */
  async function pinRecord(record: ScreenshotRecord): Promise<void> {
    try {
      const dataUrl = await invoke<string>('read_image_as_base64', { path: record.path });
      const dpr = window.devicePixelRatio || 2;
      const sw = window.screen.availWidth || window.screen.width;
      const sh = window.screen.availHeight || window.screen.height;
      const baseW = record.width / dpr;
      const baseH = record.height / dpr;
      const maxW = sw * 0.5;
      const maxH = sh * 0.5;
      const ratio = Math.min(maxW / baseW, maxH / baseH, 1);
      const finalW = Math.round(baseW * ratio);
      const finalH = Math.round(baseH * ratio);

      const pinId = `pin-${Date.now()}`;
      const encoded = encodeURIComponent(dataUrl);
      await createPreparedWindow(pinId, {
        url: `/#/pin?type=image&content=${encoded}&w=${finalW}&h=${finalH}`,
        width: finalW,
        height: finalH,
        x: Math.round((sw - finalW) / 2),
        y: Math.round((sh - finalH) / 2),
        decorations: false,
        transparent: true,
        alwaysOnTop: true,
        shadow: true,
        resizable: true,
        skipTaskbar: true,
      });
    }
    catch (e) {
      logger.error('screenshot', '钉住失败', e);
    }
  }

  /** 图片格式转换 — 另存为指定格式 */
  async function convertScreenshot(record: ScreenshotRecord, format: string): Promise<void> {
    try {
      const ext = format.toLowerCase();
      const outPath = record.path.replace(/\.[^.]+$/, `.${ext}`);
      await fasty.image.convert(record.path, outPath);
      logger.info('screenshot', `格式转换完成: ${outPath}`);
      await loadHistory();
    }
    catch (e) {
      logger.error('screenshot', '格式转换失败', e);
    }
  }

  return {
    isCapturing,
    doCapture,
    openEditorWindow,
    openInEditor,
    pinRecord,
    convertScreenshot,
  };
}
