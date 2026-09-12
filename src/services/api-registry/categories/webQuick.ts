// @author ixxxxoooo
/** Web 快捷功能索引与执行 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const webQuickApi: Record<string, ApiDefinition> = {
  'webQuick.sync': {
    invoke: 'sync_web_quick_features',
    mapArgs: () => ({}),
  },
  'webQuick.run': {
    invoke: 'web_quick_run',
    mapArgs: (featureId: string, query?: string) => ({ featureId, query }),
  },
};

export const webQuickSdkMethods: SdkMethodMeta[] = [
  { method: 'webQuick.sync', path: 'webQuick.sync', params: [] },
  { method: 'webQuick.run', path: 'webQuick.run', params: ['featureId', 'query'] },
];
