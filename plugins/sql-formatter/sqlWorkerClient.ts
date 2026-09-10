// @author ixxxxoooo
// 格式化放入独立 Worker；新请求取消旧计算，避免后台排队和过期回写。
import type { SqlDialectId } from './sqlDialectUtils';

export interface SqlWork {
  sql: string
  dialect: SqlDialectId
  indent: number
  mode: 'format' | 'minify'
}
export interface SqlWorkerClient {
  run: (work: SqlWork) => Promise<string>
  cancel: () => void
  dispose: () => void
}

export function createSqlWorkerClient(
  factory: () => Worker = () => new Worker(new URL('./sqlFormat.worker.ts', import.meta.url), { type: 'module' }),
): SqlWorkerClient {
  let worker: Worker | null = null;
  let rejectPending: ((reason: Error) => void) | null = null;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function dispose(): void {
    clearTimeout(timeout);
    worker?.terminate();
    worker = null;
    const reject = rejectPending;
    rejectPending = null;
    reject?.(new DOMException('Cancelled', 'AbortError'));
  }
  return {
    dispose,
    cancel() {
      if (rejectPending)
        dispose();
    },
    run(work) {
      if (rejectPending)
        dispose();
      return new Promise((resolve, reject) => {
        worker ??= factory();
        rejectPending = reject;
        timeout = setTimeout(() => {
          const pending = rejectPending;
          rejectPending = null;
          dispose();
          pending?.(new Error('Formatting timed out'));
        }, 15000);
        worker.onmessage = (event: MessageEvent<{ result?: string, error?: string }>) => {
          clearTimeout(timeout);
          rejectPending = null;
          if (event.data.error)
            reject(new Error(event.data.error));
          else resolve(event.data.result ?? '');
        };
        worker.onerror = () => {
          rejectPending = null;
          dispose();
          reject(new Error('Formatting worker failed'));
        };
        worker.postMessage(work);
      });
    },
  };
}
