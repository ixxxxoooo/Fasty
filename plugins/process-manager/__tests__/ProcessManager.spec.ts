import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import ProcessManager from '../ProcessManager.vue';

const mockGetProcesses = vi.fn().mockResolvedValue([]);

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn().mockResolvedValue(() => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    sysmon: {
      getProcesses: (...args: unknown[]) => mockGetProcesses(...args),
    },
    killProcess: vi.fn(),
  },
}));

describe('processManager.vue', () => {
  beforeEach(() => {
    mockGetProcesses.mockClear();
    mockGetProcesses.mockResolvedValue([]);
  });

  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(ProcessManager, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(mockGetProcesses).toHaveBeenCalled();
    wrapper.unmount();
  });
});
