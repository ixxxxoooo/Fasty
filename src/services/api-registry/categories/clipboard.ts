// @author ixxxxoooo
/** 剪贴板 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const clipboardApi: Record<string, ApiDefinition> = {
  'clipboard.getHistory': {
    invoke: 'get_clipboard_history',
    permission: 'clipboard.read',
    mapArgs: (limit?: number, contentType?: string) => ({ limit: limit ?? 100, contentType }),
  },
  'clipboard.getFavorites': {
    invoke: 'get_clipboard_favorites',
    permission: 'clipboard.read',
    mapArgs: (limit?: number) => ({ limit: limit ?? 100 }),
  },
  'clipboard.write': {
    invoke: 'write_to_clipboard',
    permission: 'clipboard.write',
    mapArgs: (content: string) => ({ content }),
  },
  'clipboard.search': {
    invoke: 'search_clipboard',
    permission: 'clipboard.read',
    mapArgs: (query: string, limit?: number) => ({ query, limit: limit ?? 50 }),
  },
  'clipboard.add': {
    invoke: 'add_clipboard_entry',
    permission: 'clipboard.write',
    mapArgs: (content: string, contentType?: string) => ({ content, contentType: contentType ?? 'text' }),
  },
  'clipboard.remove': {
    invoke: 'delete_clipboard_entry',
    permission: 'clipboard.write',
    mapArgs: (id: number) => ({ id }),
  },
  'clipboard.clear': {
    invoke: 'clear_clipboard_history',
    permission: 'clipboard.write',
    mapArgs: () => ({}),
  },
  'clipboard.togglePin': {
    invoke: 'toggle_clipboard_pin',
    permission: 'clipboard.write',
    mapArgs: (id: number) => ({ id }),
  },
  'clipboard.toggleFavorite': {
    invoke: 'toggle_clipboard_favorite',
    permission: 'clipboard.write',
    mapArgs: (id: number) => ({ id }),
  },
  'clipboard.readImage': {
    invoke: 'clipboard_read_image',
    permission: 'clipboard.read',
    mapArgs: () => ({}),
  },
  'clipboard.copyImageData': {
    invoke: 'copy_image_to_clipboard',
    permission: 'clipboard.write',
    mapArgs: (data: string) => ({ data }),
  },
  'clipboard.writeImageFile': {
    invoke: 'write_image_file_to_clipboard',
    permission: 'clipboard.write',
    mapArgs: (path: string) => ({ path }),
  },
};

export const clipboardSdkMethods: SdkMethodMeta[] = [
  { method: 'clipboard.getHistory', path: 'clipboard.getHistory', params: ['limit', 'contentType'] },
  { method: 'clipboard.getFavorites', path: 'clipboard.getFavorites', params: ['limit'] },
  { method: 'clipboard.write', path: 'clipboard.write', params: ['content'] },
  { method: 'clipboard.search', path: 'clipboard.search', params: ['query', 'limit'] },
  { method: 'clipboard.add', path: 'clipboard.add', params: ['content', 'contentType'] },
  { method: 'clipboard.remove', path: 'clipboard.remove', params: ['id'] },
  { method: 'clipboard.clear', path: 'clipboard.clear', params: [] },
  { method: 'clipboard.togglePin', path: 'clipboard.togglePin', params: ['id'] },
  { method: 'clipboard.toggleFavorite', path: 'clipboard.toggleFavorite', params: ['id'] },
  { method: 'clipboard.copyImageData', path: 'clipboard.copyImageData', params: ['data'] },
  { method: 'clipboard.writeImageFile', path: 'clipboard.writeImageFile', params: ['path'] },
];

/** 剪贴板增强 API 的 SDK 元数据（在 fs 增强之后注册） */
export const clipboardEnhancedSdkMethods: SdkMethodMeta[] = [
  { method: 'clipboard.readImage', path: 'clipboard.readImage', params: [] },
];
