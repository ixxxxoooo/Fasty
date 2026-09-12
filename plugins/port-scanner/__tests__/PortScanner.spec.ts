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
    clipboard: { write: vi.fn() },
    sysmon: {
      scanPorts: vi.fn().mockResolvedValue([]),
      queryPort: vi.fn().mockResolvedValue([]),
      getListeningPorts: vi.fn().mockResolvedValue([]),
    },
  },
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
}));

describe('portScanner.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
