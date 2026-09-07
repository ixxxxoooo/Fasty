import { invoke } from '@tauri-apps/api/core';
import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SystemInfo from '../SystemInfo.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    getBatteryInfo: vi.fn().mockResolvedValue(null),
  },
}));

describe('systemInfo.vue', () => {
  it('组件能正常渲染', async () => {
    (invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      os: { name: 'macOS', kernel_version: '1', os_version: '15', hostname: 'test', uptime: 3600, arch: 'arm64' },
      cpu: { brand: 'Apple', physical_cores: 8, logical_cores: 8, usage: 10, per_core_usage: [], frequency: 3000 },
      memory: { total: 16e9, used: 8e9, available: 8e9, usage_percent: 50, swap_total: 0, swap_used: 0 },
      disks: [],
      networks: [],
    });

    const wrapper = mountWithI18n(SystemInfo, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.system-info').exists()).toBe(true);
    wrapper.unmount();
  });
});
