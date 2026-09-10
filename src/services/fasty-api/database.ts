// @author ixxxxoooo
// 内置插件可固定持久化归属，后台回调不会继承后来打开的插件上下文。
import { invoke } from '@tauri-apps/api/core';
import { dbApi } from '../api-registry/categories/db';

export interface PluginDatabase {
  put: (key: string, value: string) => Promise<void>
  get: (key: string) => Promise<string | null>
  remove: (key: string) => Promise<void>
  list: (prefix?: string) => Promise<Array<{ key: string, value: string }>>
  clear: () => Promise<void>
}
export function createPluginDatabase(pluginId: string): PluginDatabase {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(pluginId))
    throw new TypeError('Invalid plugin ID');
  const owner = { pluginId, callerPluginId: pluginId };
  return {
    put: (key, value) => invoke('db_put', { ...dbApi['db.put'].mapArgs(key, value), ...owner }),
    get: key => invoke('db_get', { ...dbApi['db.get'].mapArgs(key), ...owner }),
    remove: key => invoke('db_remove', { ...dbApi['db.remove'].mapArgs(key), ...owner }),
    list: prefix => invoke('db_list', { prefix, ...owner }),
    clear: () => invoke('db_clear', owner),
  };
}
