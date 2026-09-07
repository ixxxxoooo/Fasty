// @author ixxxxoooo
/** 文件系统 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const fsApi: Record<string, ApiDefinition> = {
  'fs.readFile': {
    invoke: 'read_file',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.writeFile': {
    invoke: 'write_file',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string, content: string) => ({ path, content }),
  },
  'fs.readDir': {
    invoke: 'read_dir',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.fileExists': {
    invoke: 'file_exists',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.fileMetadata': {
    invoke: 'file_metadata',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'startDrag': {
    invoke: 'start_drag',
    permission: 'filesystem',
    mapArgs: (paths: string | string[]) => ({ paths: Array.isArray(paths) ? paths : [paths] }),
  },
  'fs.rename': {
    invoke: 'fs_rename',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (from: string, to: string) => ({ from, to }),
  },
  'fs.copy': {
    invoke: 'fs_copy',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (from: string, to: string) => ({ from, to }),
  },
  'fs.delete': {
    invoke: 'fs_delete',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.mkdir': {
    invoke: 'fs_mkdir',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string, recursive?: boolean) => ({ path, recursive: recursive ?? true }),
  },
  'fs.writeBinary': {
    invoke: 'fs_write_binary',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string, base64Data: string) => ({ path, base64Data }),
  },
};

export const fsSdkMethods: SdkMethodMeta[] = [
  { method: 'fs.readFile', path: 'fs.readFile', params: ['path'] },
  { method: 'fs.writeFile', path: 'fs.writeFile', params: ['path', 'content'] },
  { method: 'fs.readDir', path: 'fs.readDir', params: ['path'] },
  { method: 'fs.fileExists', path: 'fs.fileExists', params: ['path'] },
  { method: 'fs.fileMetadata', path: 'fs.fileMetadata', params: ['path'] },
  { method: 'startDrag', path: 'startDrag', params: ['paths'] },
];

/** 文件系统增强 API 的 SDK 元数据（v11，在 tools 之后注册） */
export const fsEnhancedSdkMethods: SdkMethodMeta[] = [
  { method: 'fs.rename', path: 'fs.rename', params: ['from', 'to'] },
  { method: 'fs.copy', path: 'fs.copy', params: ['from', 'to'] },
  { method: 'fs.delete', path: 'fs.delete', params: ['path'] },
  { method: 'fs.mkdir', path: 'fs.mkdir', params: ['path', 'recursive'] },
  { method: 'fs.writeBinary', path: 'fs.writeBinary', params: ['path', 'base64Data'] },
];
