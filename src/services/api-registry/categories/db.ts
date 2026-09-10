// @author ixxxxoooo
/** 数据存储 API（自动隔离到当前插件 ID） */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const dbApi: Record<string, ApiDefinition> = {
  'db.put': {
    invoke: 'db_put',
    injectPluginId: true,
    mapArgs: (...args: unknown[]) => {
      validateArgs(args, 2);
      return { key: args[0], value: args[1] };
    },
  },
  'db.get': {
    invoke: 'db_get',
    injectPluginId: true,
    mapArgs: (...args: unknown[]) => {
      validateArgs(args, 1);
      return { key: args[0] };
    },
  },
  'db.remove': {
    invoke: 'db_remove',
    injectPluginId: true,
    mapArgs: (...args: unknown[]) => {
      validateArgs(args, 1);
      return { key: args[0] };
    },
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

/** 拒绝过期签名，避免第三个参数中的真实数据被静默丢弃。 */
function validateArgs(args: unknown[], count: number): void {
  if (args.length !== count || args.some(value => typeof value !== 'string') || !String(args[0]).trim())
    throw new TypeError('Invalid database arguments');
}
