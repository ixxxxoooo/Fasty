import { invoke } from '@tauri-apps/api/core';
import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import Screenshot from '../Screenshot.vue';
import { clampOcrPanelWidth, OCR_PANEL_MIN_W } from '../screenshotOcrUtils';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
    ocr: {
      recognize: vi.fn().mockResolvedValue({ text: 'hello ocr', blocks: [] }),
    },
    clipboard: {
      write: vi.fn().mockResolvedValue(true),
    },
  },
}));

describe('screenshot.vue', () => {
  beforeEach(() => {
    (invoke as ReturnType<typeof vi.fn>).mockImplementation(async (cmd: string) => {
      if (cmd === 'get_screenshot_history')
        return [];
      if (cmd === 'db_get')
        return null;
      return undefined;
    });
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
    expect(wrapper.find('.preview-col').exists()).toBe(true);
    wrapper.unmount();
  });

  it('oCR 面板宽度可被钳制到合法区间', () => {
    expect(clampOcrPanelWidth(100)).toBe(OCR_PANEL_MIN_W);
  });
});
