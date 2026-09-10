// @author ixxxxoooo
// 截图插件生命周期：挂载初始化与键盘监听清理

import type { Ref } from 'vue';
import { listen } from '@tauri-apps/api/event';
import { onMounted, onUnmounted } from 'vue';
import { logger } from '@/utils/logger';
import { createResourceScope } from '@/utils/resourceScope';

export interface UseScreenshotLifecycleOptions {
  initialCommand: Ref<string> | undefined
  loadSettings: () => Promise<void>
  loadHistory: () => Promise<void>
  selectAndPreview: (idx: number) => void
  historyLength: () => number
  doCapture: (mode: 'area' | 'fullscreen' | 'window') => Promise<void>
  onKeyDown: (e: KeyboardEvent) => void
}

export function useScreenshotLifecycle(options: UseScreenshotLifecycleOptions) {
  const { initialCommand, loadSettings, loadHistory, selectAndPreview, historyLength, doCapture, onKeyDown } = options;

  const resources = createResourceScope();
  onMounted(async () => {
    try {
      resources.add(
        await listen('screenshot-history-updated', () => {
          if (!resources.disposed)
            void loadHistory();
        }),
      );
    }
    catch (error: unknown) {
      logger.warn('screenshot', '历史监听失败', error);
    }
    if (resources.disposed)
      return;
    document.addEventListener('keydown', onKeyDown);
    await loadSettings();
    await loadHistory();
    // 自动选中第一条
    if (historyLength() > 0)
      selectAndPreview(0);
    const cmd = initialCommand?.value;
    if (cmd === 'area')
      await doCapture('area');
    else if (cmd === 'fullscreen')
      await doCapture('fullscreen');
    else if (cmd === 'window')
      await doCapture('window');
  });

  onUnmounted(() => {
    resources.dispose();
    document.removeEventListener('keydown', onKeyDown);
  });
}
