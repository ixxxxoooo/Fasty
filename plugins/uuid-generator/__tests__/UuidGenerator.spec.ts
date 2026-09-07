import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import UuidGenerator from '../UuidGenerator.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('uuidGenerator.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(UuidGenerator, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
