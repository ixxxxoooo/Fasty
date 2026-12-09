// @author ixxxxoooo
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { useScopedTimeout } from '../useScopedTimeout';

describe('useScopedTimeout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('重复调度只会触发最后一次', () => {
    const { schedule } = useScopedTimeout();
    const fn = vi.fn();
    schedule(() => fn('a'), 100);
    schedule(() => fn('b'), 100);
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('b');
  });

  it('组件卸载后不再触发任务', () => {
    const fn = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup() {
          useScopedTimeout().schedule(fn, 100);
          return () => null;
        },
      }),
    );
    wrapper.unmount();
    vi.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
  });
});
