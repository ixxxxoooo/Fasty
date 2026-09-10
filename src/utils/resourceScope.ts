// @author ixxxxoooo
// 异步资源所有权：卸载后才完成注册的监听器也必须立即释放。
import { logger } from './logger';

export interface ResourceScope {
  readonly disposed: boolean
  add: (cleanup: () => void) => void
  dispose: () => void
}

export function createResourceScope(): ResourceScope {
  const cleanups = new Set<() => void>();
  let disposed = false;
  function release(cleanup: () => void): void {
    try {
      cleanup();
    }
    catch (error: unknown) {
      logger.warn('resources', '清理资源失败', error);
    }
  }
  return {
    get disposed() {
      return disposed;
    },
    add(cleanup) {
      if (disposed)
        release(cleanup);
      else cleanups.add(cleanup);
    },
    dispose() {
      if (disposed)
        return;
      disposed = true;
      cleanups.forEach(release);
      cleanups.clear();
    },
  };
}
