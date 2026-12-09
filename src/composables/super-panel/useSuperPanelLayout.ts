import type { WatchSource } from 'vue';
import { getCurrentWindow, LogicalPosition, LogicalSize } from '@tauri-apps/api/window';
// @author ixxxxoooo
// 超级面板窗口高度自适应 composable
import { nextTick, onUnmounted, watch } from 'vue';
import { logger } from '@/utils/logger';

const ROOT_SELECTOR = '.super-panel-root';

/** 缓存当前窗口已生效的逻辑高度，避免重复触发底层 setSize */
let lastAppliedHeight = 0;
let adjustRafId: number | null = null;
let resizeObserver: ResizeObserver | null = null;
let observedRoot: Element | null = null;
let popupDirY: 'down' | 'up' = 'down';

/**
 * 超级面板窗口高度自适应
 * @param watchSources 内容变化时需重新计算高度的响应式源
 */
export function useSuperPanelLayout(watchSources: WatchSource<unknown>[] = []) {
  /**
   * 设置当前垂直弹出方向与初始参考高度（由后端 super-panel-show-v2 事件驱动）
   * @param dir 垂直弹出方向：'down'（向下）或 'up'（向上）
   * @param initialHeight 窗口初始逻辑高度（默认 320）
   */
  function setPopupDirection(dir: 'down' | 'up', initialHeight?: number) {
    popupDirY = dir;
    if (initialHeight && initialHeight > 0) {
      lastAppliedHeight = initialHeight;
    }
  }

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
          const win = getCurrentWindow();
          const heightDelta = targetHeight - lastAppliedHeight;
          lastAppliedHeight = targetHeight;
          try {
            // 当向上弹出时，窗口尺寸伸缩必须以底边为锚点，保持底边与鼠标光标距离恒定（<= 10px）
            if (popupDirY === 'up') {
              const currentPos = await win.innerPosition();
              const newY = currentPos.y - heightDelta;
              await win.setPosition(new LogicalPosition(currentPos.x, newY));
            }
            await win.setSize(new LogicalSize(390, targetHeight));
          }
          catch (e: unknown) {
            logger.debug('super-panel', '调整窗口高度失败（平台微缩放异常可忽略）', e);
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

    // 同一根节点已在观察时直接复用，避免多处调用造成 observer 反复重建
    if (resizeObserver && observedRoot === root)
      return;
    resizeObserver?.disconnect();

    resizeObserver = new ResizeObserver(() => {
      void adjustWindowHeight();
    });
    resizeObserver.observe(root);
    observedRoot = root;
  }

  /** 清理布局相关资源 */
  function destroyLayout() {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
      observedRoot = null;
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
    setPopupDirection,
  };
}
