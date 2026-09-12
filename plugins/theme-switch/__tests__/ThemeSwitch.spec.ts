import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import ThemeSwitch from '../ThemeSwitch.vue';

const mockReplace = vi.fn();

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    executeMainHide: vi.fn().mockResolvedValue(undefined),
    hideMainWindow: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('themeSwitch.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(ThemeSwitch, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.theme-fallback').exists()).toBe(true);
    wrapper.unmount();
  });
});
