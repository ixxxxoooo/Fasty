// @author ixxxxoooo
/**
 * 插件 API 权限系统
 *
 * 敏感 API 在调用前检查当前插件是否声明了所需权限；
 * 权限在 plugin.json 的 permissions 数组中声明，未声明时抛出 PermissionDeniedError。
 */

import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

/**
 * 权限拒绝错误 — 当插件调用未声明权限的 API 时抛出
 */
export class PermissionDeniedError extends Error {
  public readonly pluginId: string;
  public readonly permission: string;

  constructor(pluginId: string, permission: string) {
    super(`插件 "${pluginId}" 未声明权限 "${permission}"，请在 plugin.json 的 permissions 中添加`);
    this.name = 'PermissionDeniedError';
    this.pluginId = pluginId;
    this.permission = permission;
  }
}

/** 当前活跃插件上下文，由 PluginView 在插件进入/退出时设置 */
let _currentPluginId: string | null = null;

/** 权限检查缓存：pluginId:permission → boolean，避免重复 IPC */
const _permissionCache = new Map<string, boolean>();

/**
 * 设置当前活跃插件 ID（由 PluginView 调用）
 * @param pluginId 插件 ID，null 表示无活跃插件
 */
export function setCurrentPluginId(pluginId: string | null): void {
  _currentPluginId = pluginId;
}

/** 获取当前活跃插件 ID */
export function getCurrentPluginId(): string | null {
  return _currentPluginId;
}

/** 当前调用方插件 ID（传给 Rust 侧权限校验） */
export function callerPluginId(): string | null {
  return _currentPluginId;
}

/**
 * 清除指定插件的权限缓存
 * @param pluginId 插件 ID，不传则清除全部
 */
export function clearPermissionCache(pluginId?: string): void {
  if (pluginId) {
    for (const key of _permissionCache.keys()) {
      if (key.startsWith(`${pluginId}:`))
        _permissionCache.delete(key);
    }
  }
  else {
    _permissionCache.clear();
  }
}

/**
 * 检查当前插件是否拥有指定权限
 * @param permission 所需权限标识
 * @throws PermissionDeniedError 权限不足时抛出
 */
export async function requirePermission(permission: string): Promise<void> {
  if (!_currentPluginId)
    return; // 非插件上下文（Launcher/Settings）不限制

  const cacheKey = `${_currentPluginId}:${permission}`;
  if (_permissionCache.has(cacheKey)) {
    if (!_permissionCache.get(cacheKey)) {
      throw new PermissionDeniedError(_currentPluginId, permission);
    }
    return;
  }

  const allowed = await invoke<boolean>('check_plugin_permission', {
    pluginId: _currentPluginId,
    permission,
  });
  _permissionCache.set(cacheKey, allowed);

  if (!allowed) {
    logger.warn('fasty-api', `权限拒绝: 插件 ${_currentPluginId} 缺少 ${permission}`);
    throw new PermissionDeniedError(_currentPluginId, permission);
  }
}
