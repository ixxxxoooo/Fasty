// @author ixxxxoooo
/** 全局设置读写 API（底层 invoke，副作用由上层按需 emit） */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const settingsApi: Record<string, ApiDefinition> = {
  'settings.get': {
    invoke: 'get_setting',
    permission: 'settings.read',
    injectPluginId: true,
    mapArgs: (key: string) => ({ key }),
  },
  'settings.set': {
    invoke: 'set_setting',
    permission: 'settings.write',
    injectPluginId: true,
    mapArgs: (key: string, value: string) => ({ key, value }),
  },
};

export const settingsSdkMethods: SdkMethodMeta[] = [
  { method: 'settings.get', path: 'settings.get', params: ['key'] },
  { method: 'settings.set', path: 'settings.set', params: ['key', 'value'] },
];
