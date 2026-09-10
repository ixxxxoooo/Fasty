// @author ixxxxoooo
// 裸壳窗口在 DOM、图片和画布完成首帧后显示，并通知来源窗口安全交接。

import type { Ref } from 'vue';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { nextTick, onUnmounted, ref } from 'vue';
import { logger } from '@/utils/logger';
import { WINDOW_PRESENTED_EVENT } from '@/utils/windowPresentation';

const HIDDEN_PAINT_FALLBACK_MS = 100;

interface PreparedWindow {
  loadFailed: Ref<boolean>
  signal: AbortSignal
  present: () => Promise<void>
  fail: (error: unknown) => Promise<void>
}

export function usePreparedWindow(): PreparedWindow {
  const controller = new AbortController();
  const loadFailed = ref(false);
  let presentation: Promise<void> | undefined;
  let frame = 0;
  let paintTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelPaint: (() => void) | undefined;

  function afterPaint(allowHiddenFallback = false): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (): void => {
        cancelAnimationFrame(frame);
        clearTimeout(paintTimer);
        frame = 0;
        cancelPaint = undefined;
        resolve();
      };
      cancelPaint = () => reject(new Error('Window presentation cancelled'));
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(finish);
      });
      // WKWebView 在隐藏窗口可能暂停 rAF；此时底图已解码、画布已同步绘制。
      // 兜底只用于首次 show 前，绝不能用超时替代显示后的交接确认。
      if (allowHiddenFallback)
        paintTimer = setTimeout(finish, HIDDEN_PAINT_FALLBACK_MS);
    });
  }

  async function showPrepared(): Promise<void> {
    await nextTick();
    await afterPaint(true);
    controller.signal.throwIfAborted();
    const win = getCurrentWebviewWindow();
    await win.show();
    await win.setFocus();
    // 显示后的合成帧也完成再通知，来源图片在此之前一直保留。
    await afterPaint();
    await emit(WINDOW_PRESENTED_EVENT, { label: win.label });
  }

  function present(): Promise<void> {
    if (controller.signal.aborted)
      return Promise.resolve();
    presentation ??= showPrepared();
    return presentation;
  }

  async function fail(error: unknown): Promise<void> {
    logger.error('window', '图片窗口加载失败', error);
    if (controller.signal.aborted)
      return;
    loadFailed.value = true;
    try {
      const win = getCurrentWebviewWindow();
      await nextTick();
      await win.show();
      await emit(WINDOW_PRESENTED_EVENT, { label: win.label, error: String(error) });
    }
    catch (reportError: unknown) {
      logger.warn('window', '展示窗口错误状态失败', reportError);
    }
  }

  onUnmounted(() => {
    controller.abort();
    cancelAnimationFrame(frame);
    clearTimeout(paintTimer);
    cancelPaint?.();
  });

  return { loadFailed, signal: controller.signal, present, fail };
}
