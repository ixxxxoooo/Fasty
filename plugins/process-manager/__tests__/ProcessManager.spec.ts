import { invoke } from '@tauri-apps/api/core';
import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import ProcessManager from '../ProcessManager.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn().mockResolvedValue(() => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
  },
}));

describe('processManager.vue', () => {
  beforeEach(() => {
    (invoke as ReturnType<typeof vi.fn>).mockImplementation(async (cmd: string) => {
      if (cmd === 'get_processes')
        return [];
      return undefined;
    });
  });

  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(ProcessManager, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
