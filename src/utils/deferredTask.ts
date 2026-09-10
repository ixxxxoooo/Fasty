// @author ixxxxoooo
// 同步编辑任务防抖，连续输入也有最大等待时间；切换和关闭前可同步强刷。
export interface DeferredTask {
  schedule: () => void
  flush: () => void
  cancel: () => void
}
export function createDeferredTask(callback: () => void, delay = 300, maxWait = 1500): DeferredTask {
  let idle: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  function cancel(): void {
    clearTimeout(idle);
    clearTimeout(deadline);
    idle = undefined;
    deadline = undefined;
    pending = false;
  }
  function flush(): void {
    const run = pending;
    cancel();
    if (run)
      callback();
  }
  return {
    cancel,
    flush,
    schedule() {
      pending = true;
      clearTimeout(idle);
      idle = setTimeout(flush, delay);
      deadline ??= setTimeout(flush, maxWait);
    },
  };
}
