import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import StockTicker from '../StockTicker.vue';

vi.mock('@/composables/usePluginWindow', () => ({
  getCurrent: () => ({
    label: 'launcher',
    setAlwaysOnTop: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn().mockResolvedValue(() => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    httpRequest: vi.fn().mockResolvedValue({ status: 200, body: '{}' }),
    emitFastyEvent: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('stockTicker.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(StockTicker, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
