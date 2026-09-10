// @author ixxxxoooo
/**
 * 从 api-registry 注册表自动生成 API 调用函数
 */

import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { logger } from '@/utils/logger';
import { API_REGISTRY } from '../api-registry';
import { applyHostPinLabels } from '../nativePinLabels';
import { callerPluginId, requirePermission } from './permission';

/**
 * 从注册表定义自动生成一个 API 调用函数
 * @param methodName 注册表中的方法名
 * @returns 异步调用函数
 */
// eslint-disable-next-line ts/no-explicit-any -- 动态 API 生成器，参数与返回值类型由注册表运行时决定
function createApiCaller(methodName: string): (...args: any[]) => Promise<any> {
  const def = API_REGISTRY[methodName];
  if (!def)
    throw new Error(`API "${methodName}" 未在注册表中定义`);

  return async (...args: unknown[]) => {
    const pluginId = callerPluginId();
    // 权限检查
    if (def.permission) {
      await requirePermission(def.permission, pluginId);
    }
    // 参数映射
    const params = def.mapArgs(...args);
    applyHostPinLabels(methodName, params);
    // 注入 pluginId
    if (def.injectPluginId) {
      params.pluginId = pluginId;
    }
    // 日志（debug 级别，避免生产环境日志噪声）
    logger.debug('fasty-api', `${methodName}: ${args.length} arguments`);
    // 执行
    if (def.invoke) {
      return invoke(def.invoke, params);
    }
    if (def.emitEvent) {
      return emit(def.emitEvent, params);
    }
    return undefined;
  };
}

/** 批量从注册表生成全部 API 调用函数 */
// eslint-disable-next-line ts/no-explicit-any -- 动态 API 生成器，参数与返回值类型由注册表运行时决定
const _apiCallers = new Map<string, (...args: any[]) => Promise<any>>();
for (const methodName of Object.keys(API_REGISTRY)) {
  _apiCallers.set(methodName, createApiCaller(methodName));
}

/** 按方法名获取自动生成的 API 调用函数 */
// eslint-disable-next-line ts/no-explicit-any -- 动态 API 生成器，参数与返回值类型由注册表运行时决定
export function api(method: string): (...args: any[]) => Promise<any> {
  const fn = _apiCallers.get(method);
  if (!fn)
    throw new Error(`API "${method}" 未注册`);
  return fn;
}
