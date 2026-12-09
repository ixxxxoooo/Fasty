// @author ixxxxoooo
/** Shell / 系统 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const shellApi: Record<string, ApiDefinition> = {
  'shell.openPath': {
    invoke: 'shell_open_path',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'shell.openUrl': {
    invoke: 'shell_open_url',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (url: string) => ({ url }),
  },
  'shell.showInFolder': {
    invoke: 'shell_show_in_folder',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'shell.trashItem': {
    invoke: 'shell_trash_item',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'shellBeep': {
    invoke: 'shell_beep',
    mapArgs: () => ({}),
  },
  'showNotification': {
    invoke: 'show_notification',
    mapArgs: (title: string, body: string) => ({ title, body }),
  },
  'getPath': {
    invoke: 'get_path',
    mapArgs: (name: string) => ({ name }),
  },
  'getFileIcon': {
    invoke: 'get_file_icon',
    mapArgs: (path: string) => ({ path }),
  },
  'getPlatform': {
    invoke: 'get_platform',
    mapArgs: () => ({}),
  },
  'getAppVersion': {
    invoke: 'get_app_version',
    mapArgs: () => ({}),
  },
  'readCurrentFolderPath': {
    invoke: 'read_current_folder_path',
    permission: 'context.read',
    mapArgs: () => ({}),
  },
  'readCurrentBrowserUrl': {
    invoke: 'read_current_browser_url',
    permission: 'context.read',
    mapArgs: () => ({}),
  },
  'showNotificationWithId': {
    invoke: 'show_notification_with_id',
    injectPluginId: true,
    mapArgs: (title: string, body: string, notificationId: string) => ({ title, body, notificationId }),
  },
};

export const shellSdkMethods: SdkMethodMeta[] = [
  { method: 'shell.openPath', path: 'shellOpenPath', params: ['path'] },
  { method: 'shell.openUrl', path: 'shellOpenUrl', params: ['url'] },
  { method: 'shell.showInFolder', path: 'shellShowInFolder', params: ['path'] },
  { method: 'shell.trashItem', path: 'shellTrashItem', params: ['path'] },
  { method: 'shellBeep', path: 'shellBeep', params: [] },
  { method: 'showNotification', path: 'showNotification', params: ['title', 'body'] },
  { method: 'getPath', path: 'getPath', params: ['name'] },
  { method: 'getFileIcon', path: 'getFileIcon', params: ['path'] },
  { method: 'getPlatform', path: 'getPlatform', params: [] },
  { method: 'getAppVersion', path: 'getAppVersion', params: [] },
  { method: 'readCurrentFolderPath', path: 'readCurrentFolderPath', params: [] },
  { method: 'readCurrentBrowserUrl', path: 'readCurrentBrowserUrl', params: [] },
];

/** 通知增强 API 的 SDK 元数据（在硬件信息之后注册） */
export const shellNotificationSdkMethods: SdkMethodMeta[] = [
  { method: 'showNotificationWithId', path: 'showNotificationWithId', params: ['title', 'body', 'notificationId'] },
];
