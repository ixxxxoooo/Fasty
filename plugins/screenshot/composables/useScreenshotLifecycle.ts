// @author ixxxxoooo
// 截图插件生命周期：挂载初始化与键盘监听清理

import type { Ref } from 'vue';
import { onMounted, onUnmounted } from 'vue';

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

  onMounted(async () => {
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
    document.removeEventListener('keydown', onKeyDown);
  });
}
