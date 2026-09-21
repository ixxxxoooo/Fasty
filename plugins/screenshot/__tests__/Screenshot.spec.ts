import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import Screenshot from '../Screenshot.vue';
import { clampOcrPanelWidth, OCR_PANEL_MIN_W } from '../screenshotOcrUtils';

vi.mock('@/composables/usePluginWindow', () => ({
  getCurrent: () => ({
    hide: vi.fn().mockResolvedValue(undefined),
    show: vi.fn().mockResolvedValue(undefined),
    isVisible: vi.fn().mockResolvedValue(false),
  }),
}));

vi.mock('@/services/fasty-api', () => ({
  createPluginDatabase: () => ({
    get: vi.fn().mockResolvedValue(null),
    put: vi.fn().mockResolvedValue(undefined),
  }),
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
    convertFileSrc: (path: string) => path,
    onScreenshotHistoryUpdated: vi.fn().mockResolvedValue(() => {}),
    ocr: {
      recognize: vi.fn().mockResolvedValue({ text: 'hello ocr', blocks: [] }),
    },
    clipboard: {
      write: vi.fn().mockResolvedValue(true),
    },
    screenshot: {
      getHistory: vi.fn().mockResolvedValue([]),
      pruneHistory: vi.fn().mockResolvedValue(0),
      captureArea: vi.fn().mockResolvedValue({}),
      captureFullscreen: vi.fn().mockResolvedValue({}),
      captureWindow: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue(undefined),
      annotateImage: vi.fn().mockResolvedValue('/tmp/a.png'),
    },
  },
}));

describe('screenshot.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('组件能正常渲染且默认不展示 OCR 面板', async () => {
    const wrapper = mountWithI18n(Screenshot, {
      global: {
        provide: {
          pluginData: {},
          initialCommand: ref(''),
        },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.ocr-panel').exists()).toBe(false);
    wrapper.unmount();
  });

  it('clampOcrPanelWidth 应限制最小宽度', () => {
    expect(clampOcrPanelWidth(OCR_PANEL_MIN_W - 10)).toBe(OCR_PANEL_MIN_W);
  });
});
