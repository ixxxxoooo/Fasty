import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SystemInfo from '../SystemInfo.vue';

const mockGetSystemInfo = vi.fn().mockResolvedValue({
  cpu: { brand: 'Test CPU', physical_cores: 4, logical_cores: 8, usage: 10, per_core_usage: [], frequency: 2400 },
  memory: { total: 1, used: 1, available: 1, usage_percent: 50, swap_total: 0, swap_used: 0 },
  disks: [],
  networks: [],
  os: { name: 'macOS', kernel_version: '1', os_version: '1', hostname: 'h', uptime: 1, arch: 'arm64' },
});

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    sysmon: {
      getSystemInfo: (...args: unknown[]) => mockGetSystemInfo(...args),
    },
    getBatteryInfo: vi.fn().mockResolvedValue(null),
  },
}));

describe('systemInfo.vue', () => {
  beforeEach(() => {
    mockGetSystemInfo.mockClear();
  });

  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(SystemInfo);
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(mockGetSystemInfo).toHaveBeenCalled();
    wrapper.unmount();
  });
});
