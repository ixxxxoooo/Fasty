// @author ixxxxoooo
import { afterEach, expect, it, vi } from 'vitest';
import { createDeferredTask } from '../deferredTask';

afterEach(() => vi.useRealTimers());
it('coalesces edits and flushes the last pending update', () => {
  vi.useFakeTimers();
  const callback = vi.fn();
  const task = createDeferredTask(callback, 300, 1000);
  task.schedule();
  vi.advanceTimersByTime(200);
  task.schedule();
  expect(callback).not.toHaveBeenCalled();
  task.flush();
  expect(callback).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2000);
  expect(callback).toHaveBeenCalledTimes(1);
});
