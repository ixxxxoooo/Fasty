// @author ixxxxoooo
/** 系统监控 API（进程、端口、IP 等） */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const sysmonApi: Record<string, ApiDefinition> = {
  'sysmon.getSystemInfo': {
    invoke: 'get_system_info',
    mapArgs: () => ({}),
  },
  'sysmon.getProcesses': {
    invoke: 'get_processes',
    permission: 'system.monitor',
    mapArgs: (sortBy?: string, limit?: number) => ({ sortBy, limit }),
  },
  'sysmon.scanPorts': {
    invoke: 'scan_ports',
    permission: 'system.monitor',
    mapArgs: (start: number, end: number) => ({ start, end }),
  },
  'sysmon.queryPort': {
    invoke: 'query_port',
    permission: 'system.monitor',
    mapArgs: (port: number) => ({ port }),
  },
  'sysmon.getListeningPorts': {
    invoke: 'get_listening_ports',
    permission: 'system.monitor',
    mapArgs: () => ({}),
  },
  'sysmon.getLocalIps': {
    invoke: 'get_local_ips',
    mapArgs: () => ({}),
  },
  'sysmon.queryPublicIp': {
    invoke: 'query_public_ip',
    mapArgs: () => ({}),
  },
  'sysmon.queryIp': {
    invoke: 'query_ip',
    mapArgs: (ip: string) => ({ ip }),
  },
};

export const sysmonSdkMethods: SdkMethodMeta[] = [
  { method: 'sysmon.getSystemInfo', path: 'sysmon.getSystemInfo', params: [] },
  { method: 'sysmon.getProcesses', path: 'sysmon.getProcesses', params: ['sortBy', 'limit'] },
  { method: 'sysmon.scanPorts', path: 'sysmon.scanPorts', params: ['start', 'end'] },
  { method: 'sysmon.queryPort', path: 'sysmon.queryPort', params: ['port'] },
  { method: 'sysmon.getListeningPorts', path: 'sysmon.getListeningPorts', params: [] },
  { method: 'sysmon.getLocalIps', path: 'sysmon.getLocalIps', params: [] },
  { method: 'sysmon.queryPublicIp', path: 'sysmon.queryPublicIp', params: [] },
  { method: 'sysmon.queryIp', path: 'sysmon.queryIp', params: ['ip'] },
];
