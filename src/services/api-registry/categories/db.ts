// @author ixxxxoooo
/** 数据存储 API（自动隔离到当前插件 ID） */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const dbApi: Record<string, ApiDefinition> = {
  'db.put': {
    invoke: 'db_put',
    injectPluginId: true,
    mapArgs: (key: string, value: string) => ({ key, value }),
  },
  'db.get': {
    invoke: 'db_get',
    injectPluginId: true,
    mapArgs: (key: string) => ({ key }),
  },
  'db.remove': {
    invoke: 'db_remove',
    injectPluginId: true,
    mapArgs: (key: string) => ({ key }),
  },
  'db.list': {
    invoke: 'db_list',
    injectPluginId: true,
    mapArgs: (prefix?: string) => ({ prefix }),
  },
  'db.clear': {
    invoke: 'db_clear',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
};

export const dbSdkMethods: SdkMethodMeta[] = [
  { method: 'db.put', path: 'db.put', params: ['key', 'value'] },
  { method: 'db.get', path: 'db.get', params: ['key'] },
  { method: 'db.remove', path: 'db.remove', params: ['key'] },
  { method: 'db.list', path: 'db.list', params: ['prefix'] },
  { method: 'db.clear', path: 'db.clear', params: [] },
];
