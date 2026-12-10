// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { latencyTone, parseDnsServers, parseIpv4List, parseNetworkServices, parsePingMs } from '../dnsUtils';

describe('dnsUtils', () => {
  it('解析网络服务列表并过滤已禁用项', () => {
    const out = 'An asterisk (*) denotes that a network service is disabled.\nWi-Fi\n*Thunderbolt Bridge\nEthernet\n';
    expect(parseNetworkServices(out)).toEqual(['Wi-Fi', 'Ethernet']);
  });

  it('解析 DNS：无自定义时返回空数组', () => {
    expect(parseDnsServers('There aren\'t any DNS Servers set on Wi-Fi.')).toEqual([]);
    expect(parseDnsServers('8.8.8.8\n8.8.4.4\n')).toEqual(['8.8.8.8', '8.8.4.4']);
  });

  it('解析 ping 延迟', () => {
    expect(parsePingMs('64 bytes from 8.8.8.8: icmp_seq=0 ttl=117 time=12.345 ms')).toBe(12);
    expect(parsePingMs('Request timeout for icmp_seq 0')).toBeNull();
  });

  it('延迟分档', () => {
    expect(latencyTone(12)).toBe('ok');
    expect(latencyTone(64)).toBe('warn');
    expect(latencyTone(118)).toBe('bad');
  });

  it('提取合法 IPv4', () => {
    expect(parseIpv4List('1.1.1.1, 8.8.8.8 abc 300')).toEqual(['1.1.1.1', '8.8.8.8']);
  });
});
