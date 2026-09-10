// @author ixxxxoooo
// 图片窗口交接：先监听，再创建；目标首帧完成后才允许调用方关闭来源窗口。

import type { UnlistenFn } from '@tauri-apps/api/event';
import type { WebviewOptions } from '@tauri-apps/api/webview';
import type { WindowOptions } from '@tauri-apps/api/window';
import { emit, listen } from '@tauri-apps/api/event';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { logger } from '@/utils/logger';

export const WINDOW_PRESENTED_EVENT = 'fasty:window-presented';
const WINDOW_READY_TIMEOUT_MS = 15000;

export interface WindowPresentation {
  label: string
  error?: string
}

async function discardWindow(label: string): Promise<void> {
  try {
    await (await WebviewWindow.getByLabel(label))?.destroy();
  }
  catch (error: unknown) {
    logger.warn('window', '清理未就绪窗口失败', error);
  }
}

async function observePresentation(signal?: AbortSignal) {
  let target: string | undefined;
  const received = new Map<string, WindowPresentation>();
  let resolveReady!: () => void;
  let rejectReady!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  // 创建命令回包之前超时或取消，也必须有人接管 rejection。
  void ready.catch(() => undefined);
  const abort = (): void => rejectReady(new Error('Window presentation cancelled'));
  const accept = (payload: WindowPresentation): void => {
    if (payload.label === target)
      payload.error ? rejectReady(new Error(payload.error)) : resolveReady();
  };
  const unlisten = await listen<WindowPresentation>(WINDOW_PRESENTED_EVENT, ({ payload }) => {
    received.set(payload.label, payload);
    accept(payload);
  });
  const timer = setTimeout(() => rejectReady(new Error('Window presentation timed out')), WINDOW_READY_TIMEOUT_MS);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted)
    abort();
  return {
    ready,
    bind(label: string): void {
      target = label;
      const report = received.get(label);
      if (report)
        accept(report);
    },
    dispose(): void {
      clearTimeout(timer);
      unlisten();
      signal?.removeEventListener('abort', abort);
    },
  };
}

/** 支持就绪事件早于创建命令回包，超时和取消时保留来源、清理目标。 */
export async function waitForPreparedWindow(create: () => Promise<string>, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const observer = await observePresentation(signal);
  let target: string | undefined;
  let cancelled = false;
  try {
    signal?.throwIfAborted();
    const creation = create().then(async (label) => {
      target = label;
      if (cancelled)
        await discardWindow(label);
      else observer.bind(label);
    });
    await Promise.all([creation, observer.ready]);
  }
  catch (error: unknown) {
    cancelled = true;
    if (target)
      await discardWindow(target);
    throw error;
  }
  finally {
    observer.dispose();
  }
}

/** 创建时禁止显示和抢焦点；由目标视图在内容准备好后展示。 */
export async function createPreparedWindow(
  label: string,
  options: WindowOptions & Omit<WebviewOptions, 'x' | 'y' | 'width' | 'height'>,
  signal?: AbortSignal,
): Promise<void> {
  let unlistenError: UnlistenFn | undefined;
  let disposed = false;
  try {
    await waitForPreparedWindow(async () => {
      const win = new WebviewWindow(label, { ...options, visible: false, focus: false });
      try {
        const stop = await win.once('tauri://error', (event) => {
          void emit(WINDOW_PRESENTED_EVENT, { label, error: String(event.payload) }).catch(error =>
            logger.warn('window', '报告窗口创建错误失败', error),
          );
        });
        if (disposed)
          stop();
        else unlistenError = stop;
        return label;
      }
      catch (error: unknown) {
        await discardWindow(label);
        throw error;
      }
    }, signal);
  }
  finally {
    disposed = true;
    unlistenError?.();
  }
}
