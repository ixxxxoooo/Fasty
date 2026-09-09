// @author ixxxxoooo
// Launcher 拖拽 — Tauri 文件拖入事件监听

import { listen } from '@tauri-apps/api/event';
import { ref } from 'vue';
import { logger } from '@/utils/logger';

export function useLauncherDragDrop() {
  const isDragOver = ref(false);

  /** 拖拽与系统事件监听清理列表 */
  const dragUnlisteners: (() => void)[] = [];

  /**
   * 注册 Tauri 文件拖入事件监听
   * @param handleFileDrop 文件拖入处理回调
   */
  async function setupDragListeners(handleFileDrop: (paths: string[]) => void) {
    try {
      const unlisten = await listen<{ paths: string[] }>('tauri://drag-drop', (event) => {
        isDragOver.value = false;
        const paths = event.payload?.paths;
        if (paths && paths.length > 0) {
          void handleFileDrop(paths);
        }
      });
      const unlistenHover = await listen('tauri://drag-enter', () => {
        isDragOver.value = true;
      });
      const unlistenLeave = await listen('tauri://drag-leave', () => {
        isDragOver.value = false;
      });
      const unlistenOver = await listen('tauri://drag-over', () => {
        isDragOver.value = true;
      });
      // 防止拖放中断后遮罩卡住：窗口失焦时强制清除
      const clearDragOverlay = () => {
        isDragOver.value = false;
      };
      window.addEventListener('blur', clearDragOverlay);
      const onVisibilityChange = () => {
        if (document.hidden)
          clearDragOverlay();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      dragUnlisteners.push(unlisten, unlistenHover, unlistenLeave, unlistenOver);
      dragUnlisteners.push(() => {
        window.removeEventListener('blur', clearDragOverlay);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      });
    }
    catch (e: unknown) {
      logger.debug('launcher', '注册拖拽监听失败（非 Tauri 环境可忽略）', e);
    }
  }

  /** 清理所有拖拽监听 */
  function cleanupDragListeners() {
    dragUnlisteners.forEach(fn => fn());
    dragUnlisteners.length = 0;
  }

  return {
    isDragOver,
    dragUnlisteners,
    setupDragListeners,
    cleanupDragListeners,
  };
}
