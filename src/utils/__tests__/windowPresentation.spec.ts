// @author ixxxxoooo
import type { WindowPresentation } from '../windowPresentation';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPreparedWindow, waitForPreparedWindow } from '../windowPresentation';

const mocks = vi.hoisted(() => ({
  receive: (_event: { payload: WindowPresentation }) => {},
  unlisten: vi.fn(),
  destroy: vi.fn().mockResolvedValue(undefined),
  options: vi.fn(),
  errorHandler: (_event: { payload: string }) => {},
  unlistenError: vi.fn(),
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (_name, handler) => {
    mocks.receive = handler;
    return mocks.unlisten;
  }),
  emit: vi.fn(async (_name, payload) => mocks.receive({ payload })),
}));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  WebviewWindow: class {
    constructor(label: string, options: unknown) {
      mocks.options(label, options);
    }

    static async getByLabel() {
      return { destroy: mocks.destroy };
    }

    async once(_event: string, handler: typeof mocks.errorHandler) {
      mocks.errorHandler = handler;
      return mocks.unlistenError;
    }
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());
const report = (label: string, error?: string): void => mocks.receive({ payload: { label, error } });

describe('prepared window presentation', () => {
  it('keeps the source alive until the matching target has painted', async () => {
    const closeSource = vi.fn();
    const promise = waitForPreparedWindow(async () => 'pin-target').then(closeSource);
    await flushPromises();
    report('other-window');
    await vi.advanceTimersByTimeAsync(250);
    expect(closeSource).not.toHaveBeenCalled();
    report('pin-target');
    await promise;
    expect(closeSource).toHaveBeenCalledOnce();
    expect(mocks.unlisten).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('handles readiness arriving before the create command returns', async () => {
    const promise = waitForPreparedWindow(async () => {
      report('editor-target');
      return 'editor-target';
    });
    await expect(promise).resolves.toBeUndefined();
  });

  it('rejects failed targets and cleans up without closing the source', async () => {
    const promise = waitForPreparedWindow(async () => 'pin-target');
    const assertion = expect(promise).rejects.toThrow('decode failed');
    await flushPromises();
    report('pin-target', 'decode failed');
    await assertion;
    expect(mocks.destroy).toHaveBeenCalledOnce();
    expect(mocks.unlisten).toHaveBeenCalledOnce();
  });

  it('times out and discards a target even when its creation finishes late', async () => {
    let finish!: (label: string) => void;
    const promise = waitForPreparedWindow(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const assertion = expect(promise).rejects.toThrow('timed out');
    await flushPromises();
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
    expect(mocks.unlisten).toHaveBeenCalledOnce();
    finish('late-target');
    await flushPromises();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it('cancels pending presentation when the source is disposed', async () => {
    const controller = new AbortController();
    const promise = waitForPreparedWindow(async () => 'pin-target', controller.signal);
    const assertion = expect(promise).rejects.toThrow('cancelled');
    await flushPromises();
    controller.abort();
    await assertion;
    expect(mocks.destroy).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('creates hidden unfocused windows and propagates native creation errors', async () => {
    const promise = createPreparedWindow('pin-target', { url: '/#/pin', visible: true, focus: true });
    const assertion = expect(promise).rejects.toThrow('native failure');
    await flushPromises();
    expect(mocks.options).toHaveBeenCalledWith('pin-target', expect.objectContaining({ visible: false, focus: false }));
    mocks.errorHandler({ payload: 'native failure' });
    await assertion;
    expect(mocks.unlistenError).toHaveBeenCalledOnce();
  });
});
