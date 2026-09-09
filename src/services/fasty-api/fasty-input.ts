// @author ixxxxoooo
/**
 * 子输入框与搜索框推送 API
 */

import type { MainPushResult, PluginEnterAction, SubInputChangeDetail } from '@/types';
import { emit, listen } from '@tauri-apps/api/event';

/** 取消事件监听的函数类型 */
export type UnlistenFn = () => void;

/**
 * 设置子输入框 — 进入插件后，主搜索框变为子输入框
 * @param onChange 输入变化回调
 * @param placeholder 占位文本
 * @param isFocus 是否自动聚焦（默认 true）
 * @returns 取消监听函数
 */
export async function setSubInput(
  onChange: (detail: SubInputChangeDetail) => void,
  placeholder?: string,
  isFocus?: boolean,
): Promise<UnlistenFn> {
  await emit('sub-input-set', { placeholder, isFocus: isFocus ?? true });
  return listen<SubInputChangeDetail>('sub-input-change', (event) => {
    onChange(event.payload);
  });
}

/**
 * 注册搜索框推送回调 — 当用户在搜索框输入时，插件可以推送候选结果
 * @param callback 接收搜索文本，返回推送结果数组
 * @param onSelect 用户选中推送项时的回调
 * @returns 取消监听函数
 */
export async function onMainPush(
  callback: (action: { code: string, type: string, payload: string }) => MainPushResult[],
  onSelect: (action: PluginEnterAction) => boolean | void,
): Promise<UnlistenFn> {
  const unlisten = await listen<{ code: string, type: string, payload: string }>('main-push-request', (event) => {
    const results = callback(event.payload);
    void emit('main-push-response', { results });
  });

  const unlisten2 = await listen<PluginEnterAction>('main-push-select', (event) => {
    const shouldEnter = onSelect(event.payload);
    void emit('main-push-select-result', { enter: shouldEnter === true });
  });

  return () => {
    unlisten();
    unlisten2();
  };
}
