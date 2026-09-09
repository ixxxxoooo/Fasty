// @author ixxxxoooo
// 小说阅读器：书源配置注册表

import type { BookSourceConfig } from '../types';

/** 已注册书源配置注册表：sourceId -> config */
const sourceRegistry = new Map<string, BookSourceConfig>();

/**
 * 注册书源配置（幂等，重复注册以最新为准）
 * @param config 书源配置
 */
export function registerSourceConfig(config: BookSourceConfig): void {
  sourceRegistry.set(config.id, { ...config, search: { param: 'searchkey', ...config.search } });
}

/**
 * 依据书源 ID 获取注册的书源配置
 * @param sourceId 书源 ID
 */
export function getSourceConfig(sourceId: string): BookSourceConfig | undefined {
  return sourceRegistry.get(sourceId);
}
