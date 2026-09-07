import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import BatchRename from '../BatchRename.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showOpenDialog: vi.fn().mockResolvedValue(null),
    fs: {
      readDir: vi.fn().mockResolvedValue([]),
      copy: vi.fn().mockResolvedValue(undefined),
      rename: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

describe('batchRename.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(BatchRename, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
