// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import IpQuery from '../IpQuery.vue';

const publicResult = {
  ip: '115.236.18.9',
  country: '中国',
  region: '浙江',
  city: '杭州',
  isp: '电信',
  timezone: 'Asia/Shanghai',
  longitude: 120.15,
  latitude: 30.28,
  org: 'Chinanet',
  as_number: 'AS4134',
};

const { getLocalIps, queryPublicIp, queryIp } = vi.hoisted(() => ({
  getLocalIps: vi.fn(),
  queryPublicIp: vi.fn(),
  queryIp: vi.fn(),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn() },
    sysmon: { getLocalIps, queryPublicIp, queryIp },
  },
}));

function mountIpQuery() {
  return mountWithI18n(IpQuery, { global: { provide: { pluginData: {} } } });
}

describe('ipQuery.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLocalIps.mockResolvedValue(['192.168.1.23']);
    queryPublicIp.mockResolvedValue(publicResult);
    queryIp.mockResolvedValue({ ...publicResult, ip: '8.8.8.8', city: '山景城' });
  });

  it('后端返回空数据时不崩溃', async () => {
    getLocalIps.mockResolvedValue(null);
    queryPublicIp.mockResolvedValue(null);
    const wrapper = mountIpQuery();
    await flushPromises();
    expect(wrapper.findAll('.pl-stat').length).toBe(3);
    wrapper.unmount();
  });

  it('渲染本机 / 公网概览与公网详情', async () => {
    const wrapper = mountIpQuery();
    await flushPromises();
    expect(wrapper.text()).toContain('192.168.1.23');
    expect(wrapper.text()).toContain('115.236.18.9');
    expect(wrapper.find('.pl-kv').text()).toContain('AS4134');
    wrapper.unmount();
  });

  it('输入 IP 并回车后展示查询结果', async () => {
    const wrapper = mountIpQuery();
    await flushPromises();
    const input = wrapper.find('input');
    await input.setValue('8.8.8.8');
    await input.trigger('keydown.enter');
    await flushPromises();
    expect(queryIp).toHaveBeenCalledWith('8.8.8.8');
    expect(wrapper.find('.pl-kv').text()).toContain('8.8.8.8');
    wrapper.unmount();
  });
});
