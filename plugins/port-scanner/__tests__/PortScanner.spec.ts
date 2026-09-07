import { invoke } from '@tauri-apps/api/core';
import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import PortScanner from '../PortScanner.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn().mockResolvedValue(() => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('portScanner.vue', () => {
  beforeEach(() => {
    (invoke as ReturnType<typeof vi.fn>).mockImplementation(async (cmd: string) => {
      if (cmd === 'get_listening_ports')
        return [];
      return undefined;
    });
  });

  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(PortScanner, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
