// @author ixxxxoooo
/** 系统控制索引与 mainHide 命令 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const systemControlApi: Record<string, ApiDefinition> = {
  'systemControl.sync': {
    invoke: 'sync_system_control_features',
    mapArgs: () => ({}),
  },
  'systemControl.openAutomationSettings': {
    invoke: 'open_automation_settings',
    mapArgs: () => ({}),
  },
  'plugin.executeMainHide': {
    invoke: 'execute_main_hide_command',
    injectPluginId: true,
    mapArgs: (commandName: string) => ({ commandName }),
  },
};

export const systemControlSdkMethods: SdkMethodMeta[] = [
  { method: 'systemControl.sync', path: 'systemControl.sync', params: [] },
  { method: 'systemControl.openAutomationSettings', path: 'systemControl.openAutomationSettings', params: [] },
  { method: 'plugin.executeMainHide', path: 'executeMainHide', params: ['commandName'] },
];
