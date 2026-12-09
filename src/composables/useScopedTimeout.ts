// @author ixxxxoooo
// 组件作用域内的延时器 — 卸载时自动清理，重复调度会取消上一次

import { getCurrentInstance, onUnmounted } from 'vue';

export interface ScopedTimeout {
  /** 调度延时任务；重复调用会取消尚未触发的上一次任务 */
  schedule: (task: () => void, delayMs: number) => void
  /** 取消尚未触发的任务 */
  clear: () => void
}

/**
 * 创建与组件生命周期绑定的延时器
 *
 * @returns schedule / clear；组件卸载时自动 clear，避免卸载后回写状态
 */
export function useScopedTimeout(): ScopedTimeout {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clear(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(task: () => void, delayMs: number): void {
    clear();
    timer = setTimeout(() => {
      timer = null;
      task();
    }, delayMs);
  }

  if (getCurrentInstance())
    onUnmounted(clear);

  return { schedule, clear };
}
