import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SpeedTest from '../SpeedTest.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    httpRequest: vi.fn().mockResolvedValue({ status: 200, body: '' }),
    speedTest: {
      download: vi.fn().mockResolvedValue({ bytesPerSecond: 0 }),
      upload: vi.fn().mockResolvedValue({ bytesPerSecond: 0 }),
    },
    onSpeedTestProgress: vi.fn().mockResolvedValue(() => {}),
  },
}));

describe('speedTest.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(SpeedTest, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
