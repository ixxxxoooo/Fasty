// @author ixxxxoooo
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCopyFeedback } from '../useCopyFeedback';

const write = vi.hoisted(() => vi.fn());
vi.mock('@/services/fasty-api', () => ({ fasty: { clipboard: { write } } }));

describe('useCopyFeedback', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('复制后标记字段，超时后复位', () => {
    const { copiedField, copyText } = useCopyFeedback(1000);
    copyText('hello', 'main');
    expect(write).toHaveBeenCalledWith('hello');
    expect(copiedField.value).toBe('main');
    vi.advanceTimersByTime(1000);
    expect(copiedField.value).toBe('');
  });

  it('连续复制不同字段时以最后一次为准并重置计时', () => {
    const { copiedField, copyText } = useCopyFeedback(1000);
    copyText('a', 'one');
    vi.advanceTimersByTime(600);
    copyText('b', 'two');
    vi.advanceTimersByTime(600);
    expect(copiedField.value).toBe('two');
    vi.advanceTimersByTime(400);
    expect(copiedField.value).toBe('');
  });
});
