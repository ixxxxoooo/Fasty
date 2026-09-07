import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import HashCalculator from '../HashCalculator.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('hashCalculator.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(HashCalculator, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.hash-calc').exists()).toBe(true);
    wrapper.unmount();
  });
});
