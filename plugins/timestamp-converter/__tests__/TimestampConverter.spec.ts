import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import TimestampConverter from '../TimestampConverter.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('timestampConverter.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(TimestampConverter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
