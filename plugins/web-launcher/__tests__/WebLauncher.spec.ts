import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import WebLauncher from '../WebLauncher.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    shellOpenUrl: vi.fn().mockResolvedValue(undefined),
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('webLauncher.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(WebLauncher, {
      global: {
        provide: { pluginData: ref({}) },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
