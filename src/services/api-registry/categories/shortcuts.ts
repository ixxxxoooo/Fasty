// @author ixxxxoooo
/** 全局快捷键 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const shortcutsApi: Record<string, ApiDefinition> = {
  registerGlobalShortcut: {
    invoke: 'register_plugin_global_shortcut',
    permission: 'shortcut.register',
    injectPluginId: true,
    mapArgs: (shortcut: string, callbackId: string) => ({ shortcut, callbackId }),
  },
  unregisterGlobalShortcut: {
    invoke: 'unregister_plugin_global_shortcut',
    mapArgs: (shortcut: string) => ({ shortcut }),
  },
};

export const shortcutsSdkMethods: SdkMethodMeta[] = [
  { method: 'registerGlobalShortcut', path: 'registerGlobalShortcut', params: ['shortcut', 'callbackId'] },
  { method: 'unregisterGlobalShortcut', path: 'unregisterGlobalShortcut', params: ['shortcut'] },
];
