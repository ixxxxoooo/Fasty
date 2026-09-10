// @author ixxxxoooo
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { usePreparedWindow } from '../usePreparedWindow';

const mocks = vi.hoisted(() => ({ show: vi.fn(), setFocus: vi.fn(), emit: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ emit: mocks.emit }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ label: 'pin-test', show: mocks.show, setFocus: mocks.setFocus }),
}));
const frames = new Map<number, FrameRequestCallback>();
let id = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  frames.clear();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function frame(): Promise<void> {
  const queued = [...frames.values()];
  frames.clear();
  queued.forEach(callback => callback(0));
  await flushPromises();
}
function setup() {
  let api!: ReturnType<typeof usePreparedWindow>;
  const wrapper = mount(
    defineComponent({
      setup() {
        api = usePreparedWindow();
        return () => null;
      },
    }),
  );
  return { api, wrapper };
}

describe('image window first paint', () => {
  it('shows only after preparation and confirms handoff after visible painting', async () => {
    const { api, wrapper } = setup();
    const ready = api.present();
    expect(api.present()).toBe(ready);
    await flushPromises();
    expect(mocks.show).not.toHaveBeenCalled();
    await frame();
    expect(mocks.show).not.toHaveBeenCalled();
    await frame();
    expect(mocks.show).toHaveBeenCalledOnce();
    expect(mocks.emit).not.toHaveBeenCalled();
    await frame();
    await frame();
    await ready;
    expect(mocks.emit).toHaveBeenCalledWith('fasty:window-presented', { label: 'pin-test' });
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('handles suspended hidden webviews but never closes a source on a timer', async () => {
    const { api, wrapper } = setup();
    const ready = api.present();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(100);
    expect(mocks.show).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.emit).not.toHaveBeenCalled();
    await frame();
    await frame();
    await ready;
    wrapper.unmount();
  });

  it('releases paint frames and timers when disposed before presentation', async () => {
    const { api, wrapper } = setup();
    const ready = api.present();
    const assertion = expect(ready).rejects.toThrow('cancelled');
    await flushPromises();
    wrapper.unmount();
    await assertion;
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(mocks.show).not.toHaveBeenCalled();
  });
});
