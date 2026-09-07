import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import Base64Codec from '../Base64Codec.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

vi.mock('@/services/tauri', () => ({
  base64Encode: vi.fn().mockResolvedValue('encoded'),
  base64Decode: vi.fn().mockResolvedValue('decoded'),
}));

describe('base64Codec.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(Base64Codec, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
