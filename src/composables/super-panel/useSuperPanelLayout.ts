import type { WatchSource } from 'vue';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
// @author ixxxxoooo
// 超级面板窗口高度自适应 composable
import { nextTick, onUnmounted, watch } from 'vue';

const ROOT_SELECTOR = '.super-panel-root';

/** 缓存当前窗口已生效的逻辑高度，避免重复触发底层 setSize */
let lastAppliedHeight = 0;
let adjustRafId: number | null = null;
let resizeObserver: ResizeObserver | null = null;

/**
 * 超级面板窗口高度自适应
 * @param watchSources 内容变化时需重新计算高度的响应式源
 */
export function useSuperPanelLayout(watchSources: WatchSource<unknown>[] = []) {
  /** 动态调整独立浮动窗口高度 */
  async function adjustWindowHeight() {
    await nextTick();
    if (adjustRafId !== null) {
      cancelAnimationFrame(adjustRafId);
    }
    adjustRafId = requestAnimationFrame(async () => {
      adjustRafId = null;
      const root = document.querySelector(ROOT_SELECTOR) as HTMLElement | null;
      if (root) {
        const scrollH = root.scrollHeight;
        const rectH = root.getBoundingClientRect().height;
        const naturalHeight = Math.max(scrollH, rectH);
        const targetHeight = Math.min(Math.max(Math.ceil(naturalHeight), 120), 620);
        if (Math.abs(targetHeight - lastAppliedHeight) >= 2) {
          lastAppliedHeight = targetHeight;
          try {
            await getCurrentWindow().setSize(new LogicalSize(390, targetHeight));
          }
          catch {
            // 忽略平台特定微缩放异常
          }
        }
      }
    });
  }

  /** 初始化 ResizeObserver 监听根容器尺寸变化 */
  function initResizeObserver() {
    if (typeof ResizeObserver === 'undefined')
      return;
    const root = document.querySelector(ROOT_SELECTOR);
    if (!root)
      return;

    if (resizeObserver) {
      resizeObserver.disconnect();
    }

    resizeObserver = new ResizeObserver(() => {
      void adjustWindowHeight();
    });
    resizeObserver.observe(root);
  }

  /** 清理布局相关资源 */
  function destroyLayout() {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (adjustRafId !== null) {
      cancelAnimationFrame(adjustRafId);
      adjustRafId = null;
    }
  }

  if (watchSources.length > 0) {
    watch(
      watchSources,
      () => {
        void adjustWindowHeight();
      },
      { deep: true },
    );
  }

  onUnmounted(() => {
    destroyLayout();
  });

  return {
    adjustWindowHeight,
    initResizeObserver,
    destroyLayout,
  };
}
