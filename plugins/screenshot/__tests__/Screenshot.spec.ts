import { invoke } from '@tauri-apps/api/core';
import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import Screenshot from '../Screenshot.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('screenshot.vue', () => {
  beforeEach(() => {
    (invoke as ReturnType<typeof vi.fn>).mockImplementation(async (cmd: string) => {
      if (cmd === 'get_screenshot_history')
        return [];
      if (cmd === 'db_get')
        return null;
      return undefined;
    });
  });

  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(Screenshot, {
      global: {
        provide: {
          pluginData: {},
          initialCommand: ref(''),
        },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
