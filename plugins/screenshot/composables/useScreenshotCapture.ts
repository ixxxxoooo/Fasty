// @author ixxxxoooo
// 截图捕获、编辑器窗口与钉住操作

import type { CaptureResult, ScreenshotRecord } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { waitForPreparedWindow } from '@/utils/windowPresentation';

export interface UseScreenshotCaptureOptions {
  loadHistory: () => Promise<void>
}

export function useScreenshotCapture(options: UseScreenshotCaptureOptions) {
  const { loadHistory } = options;
  const isCapturing = ref(false);

  async function hideUntilInvisible(
    win: ReturnType<(typeof import('@tauri-apps/api/webviewWindow'))['getCurrentWebviewWindow']>,
  ): Promise<void> {
    await win.hide();
    // 等待窗口真正不可见（最多 500ms），避免固定延迟竞态
    const deadline = Date.now() + 500;
    while (Date.now() < deadline) {
      const visible = await win.isVisible().catch(() => false);
      if (!visible)
        break;
      await new Promise(r => setTimeout(r, 16));
    }
  }

  async function doCapture(mode: 'area' | 'fullscreen' | 'window'): Promise<void> {
    if (isCapturing.value)
      return;
    isCapturing.value = true;
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      await hideUntilInvisible(win);

      if (mode === 'fullscreen') {
        // 全屏截图保持 SCK 直通，无需覆盖层
        const res = await invoke<CaptureResult>('capture_fullscreen');
        await openEditorWindow(res.path, res.width, res.height);
        return;
      }

      // 区域/窗口截图：进入自定义覆盖层，等待确认或取消
      let finishedOk = false;
      const finished = new Promise<void>((resolve) => {
        void listen<{ ok: boolean }>('capture-overlay-finished', (event) => {
          finishedOk = event.payload.ok;
          resolve();
        }).catch((error: unknown) => {
          logger.warn('screenshot', '监听覆盖层完成事件失败', error);
          resolve();
        });
      });
      await invoke('start_interactive_capture', { mode });
      await finished;
      await loadHistory();
      // 取消时恢复插件窗口；确认后由 Rust 打开编辑器，保持隐藏
      if (!finishedOk)
        await win.show();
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
      await fasty.pinImage({ path: record.path });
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
