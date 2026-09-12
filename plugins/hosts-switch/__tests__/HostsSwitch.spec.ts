// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { fasty } from '@/services/fasty-api';
import { mountWithI18n } from '@/utils/testUtils';
import HostsSwitch from '../HostsSwitch.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    execCommand: vi.fn().mockResolvedValue({ stdout: '127.0.0.1 localhost\n', stderr: '', exit_code: 0 }),
  },
}));

describe('hostsSwitch.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(HostsSwitch, {
      global: { provide: { pluginData: reactive({}) } },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });

  it('保存并应用应自动启用方案，且写 hosts 只提权一次', async () => {
    const execCommand = vi.mocked(fasty.execCommand);
    execCommand.mockClear();

    const data = reactive<Record<string, unknown>>({
      schemes: [{ id: 's1', name: '方案 1', content: '127.0.0.1 baidu.com', enabled: false, createdAt: 1 }],
    });
    const wrapper = mountWithI18n(HostsSwitch, {
      global: { provide: { pluginData: data } },
    });
    await flushPromises();

    await wrapper.find('.btn.primary').trigger('click');
    await flushPromises();

    // 「保存并应用」会自动启用当前方案（否则会被 enabled 过滤导致什么都没写）
    const schemes = data.schemes as Array<{ enabled: boolean }>;
    expect(schemes[0].enabled).toBe(true);

    // 写 hosts + 刷 DNS 合并为一次 osascript 提权，只弹一次密码框
    const osascriptCalls = execCommand.mock.calls.filter(call => call[0] === 'osascript');
    expect(osascriptCalls).toHaveLength(1);

    wrapper.unmount();
  });
});
