// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeferredMarkdown } from '../deferredMarkdown';

afterEach(() => vi.useRealTimers());
describe('deferred Markdown', () => {
  it('keeps separate snapshots across note switches before the converter loads', async () => {
    let ready!: (value: { turndown: (html: string) => string }) => void;
    const apply = vi.fn();
    const queue = createDeferredMarkdown(
      apply,
      () =>
        new Promise((resolve) => {
          ready = resolve;
        }),
    );
    const first = { id: 'first' };
    const second = { id: 'second' };
    let html = 'first edit';
    queue.schedule(first, { getHTML: () => html });
    queue.flush();
    html = 'second edit';
    queue.schedule(second, { getHTML: () => html });
    queue.dispose();
    html = 'destroyed editor';
    ready({ turndown: value => value });
    await flushPromises();
    expect(apply.mock.calls).toEqual([
      [first, 'first edit'],
      [second, 'second edit'],
    ]);
  });
  it('coalesces typing and flushes the latest content once', async () => {
    vi.useFakeTimers();
    const apply = vi.fn();
    const convert = vi.fn((value: string) => value);
    const queue = createDeferredMarkdown(apply, async () => ({ turndown: convert }));
    await flushPromises();
    const note = { id: 'note' };
    for (let i = 0; i < 100; i++) queue.schedule(note, { getHTML: () => String(i) });
    expect(convert).not.toHaveBeenCalled();
    queue.flush();
    expect(apply).toHaveBeenCalledExactlyOnceWith(note, '99');
    queue.dispose();
    await vi.runAllTimersAsync();
    expect(convert).toHaveBeenCalledTimes(1);
  });
});
