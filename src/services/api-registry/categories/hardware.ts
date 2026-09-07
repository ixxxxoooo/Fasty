// @author ixxxxoooo
/** 硬件信息 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const hardwareApi: Record<string, ApiDefinition> = {
  getDiskInfo: {
    invoke: 'get_disk_info',
    mapArgs: () => ({}),
  },
  getBatteryInfo: {
    invoke: 'get_battery_info',
    mapArgs: () => ({}),
  },
};

export const hardwareSdkMethods: SdkMethodMeta[] = [
  { method: 'getDiskInfo', path: 'getDiskInfo', params: [] },
  { method: 'getBatteryInfo', path: 'getBatteryInfo', params: [] },
];
