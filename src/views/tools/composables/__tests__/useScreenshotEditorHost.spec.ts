import type { UseScreenshotEditorHostOptions } from '../useScreenshotEditorHost';
// @author ixxxxoooo
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import { useScreenshotEditorHost } from '../useScreenshotEditorHost';

const mock = vi.hoisted(() => ({
  pin: vi.fn(),
  close: vi.fn().mockResolvedValue(undefined),
  disposePin: vi.fn().mockResolvedValue(undefined),
  store: vi.fn().mockResolvedValue('/tmp/export.png'),
  controller: new AbortController(),
}));
vi.mock('@/services/fasty-api', () => ({
  fasty: { pinImage: mock.pin, closeImagePin: mock.disposePin },
  storeImageBlob: mock.store,
}));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ close: mock.close }) }));
vi.mock('@/composables/usePreparedWindow', () => ({
  usePreparedWindow: () => ({ signal: mock.controller.signal, loadFailed: ref(false) }),
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
afterEach(() => {
  vi.clearAllMocks();
  mock.controller = new AbortController();
});
function setup(annotated: boolean) {
  const encode = vi.fn().mockResolvedValue(new Blob(['test']));
  let host!: ReturnType<typeof useScreenshotEditorHost>;
  const wrapper = mount(
    defineComponent({
      setup() {
        host = useScreenshotEditorHost({
          editFilePath: ref('/tmp/original.png'),
          editImage: ref({}),
          shapes: { shapes: ref(annotated ? [{}] : []), exportImageBlob: encode },
          canvasRef: ref({ getBoundingClientRect: () => ({ left: 12, top: 30, width: 500, height: 200 }) }),
        } as unknown as UseScreenshotEditorHostOptions);
        return () => null;
      },
    }),
  );
  return { host, wrapper, encode };
}
describe('native pin handoff', () => {
  it('reuses the original file and keeps the editor until native presentation completes', async () => {
    let ready!: (id: string) => void;
    mock.pin.mockReturnValue(
      new Promise((resolve) => {
        ready = resolve;
      }),
    );
    const { host, wrapper, encode } = setup(false);
    const pinning = host.pinInPlace();
    await flushPromises();
    expect(encode).not.toHaveBeenCalled();
    expect(mock.close).not.toHaveBeenCalled();
    expect(mock.pin).toHaveBeenCalledWith({
      path: '/tmp/original.png',
      anchor: { x: 12, y: 30, width: 500, height: 200 },
    });
    ready('pin');
    await pinning;
    expect(mock.close).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('exports annotations once and disposes a pin that arrives after cancellation', async () => {
    mock.pin.mockImplementation(async () => {
      mock.controller.abort();
      return 'late';
    });
    const { host, wrapper, encode } = setup(true);
    await host.pinInPlace();
    expect(encode).toHaveBeenCalledOnce();
    expect(mock.store).toHaveBeenCalledOnce();
    expect(mock.disposePin).toHaveBeenCalledWith('late');
    expect(mock.close).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('rejects empty annotation exports before pinning', async () => {
    const encode = vi.fn().mockResolvedValue(new Blob([]));
    let host!: ReturnType<typeof useScreenshotEditorHost>;
    const wrapper = mount(
      defineComponent({
        setup() {
          host = useScreenshotEditorHost({
            editFilePath: ref('/tmp/original.png'),
            editImage: ref({}),
            shapes: { shapes: ref([{}]), exportImageBlob: encode },
            canvasRef: ref({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) }),
          } as unknown as UseScreenshotEditorHostOptions);
          return () => null;
        },
      }),
    );
    await host.pinInPlace();
    expect(mock.pin).not.toHaveBeenCalled();
    expect(mock.store).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
