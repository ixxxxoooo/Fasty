import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import JsonFormatter from '../JsonFormatter.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

vi.mock('@/services/tauri', () => ({
  formatJson: vi.fn().mockResolvedValue('{}'),
  minifyJson: vi.fn().mockResolvedValue('{}'),
}));

describe('jsonFormatter.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(JsonFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
