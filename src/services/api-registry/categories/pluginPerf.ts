// @author ixxxxoooo
/** 插件性能监控 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const pluginPerfApi: Record<string, ApiDefinition> = {
  'pluginPerf.getSnapshot': {
    invoke: 'get_plugin_perf_snapshot',
    mapArgs: () => ({}),
  },
  'pluginPerf.listWindows': {
    invoke: 'list_app_windows',
    permission: 'window.manage',
    mapArgs: () => ({}),
  },
  'pluginPerf.closeWindow': {
    invoke: 'close_app_window',
    permission: 'window.manage',
    mapArgs: (label: string) => ({ label }),
  },
};

export const pluginPerfSdkMethods: SdkMethodMeta[] = [
  { method: 'pluginPerf.getSnapshot', path: 'pluginPerf.getSnapshot', params: [] },
  { method: 'pluginPerf.listWindows', path: 'pluginPerf.listWindows', params: [] },
  { method: 'pluginPerf.closeWindow', path: 'pluginPerf.closeWindow', params: ['label'] },
];
