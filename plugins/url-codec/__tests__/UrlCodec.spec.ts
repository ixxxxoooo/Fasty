import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import UrlCodec from '../UrlCodec.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('urlCodec.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(UrlCodec, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
