// @author ixxxxoooo
// 子输入框 — Tauri 事件监听、值同步与 viewReady 门控

import type { Event } from '@tauri-apps/api/event';
import { emit, listen } from '@tauri-apps/api/event';
import { nextTick, provide, ref, watch } from 'vue';
import { logger } from '@/utils/logger';
import { createResourceScope } from '@/utils/resourceScope';

export function usePluginSubInput(t: (key: string) => string, getPluginId: () => string) {
  const subInputVisible = ref(false);
  const subInputValue = ref('');
  const subInputPlaceholder = ref(t('pluginView.subInputPlaceholder'));
  const subInputRef = ref<HTMLInputElement | null>(null);

  /** 向插件提供子输入框引用 */
  provide('subInputRef', subInputRef);
  provide('subInputValue', subInputValue);

  /** 子输入框事件监听器 */
  const resources = createResourceScope();
  async function listenOwned<T extends object = Record<string, unknown>>(
    name: string,
    handler: (event: Event<T>) => void,
  ): Promise<void> {
    const cleanup = await listen<T & { pluginId?: string }>(name, (event) => {
      if (!resources.disposed && event.payload?.pluginId === getPluginId())
        handler(event);
    });
    resources.add(cleanup);
  }

  /** 子输入框监听是否就绪 —— 就绪后才挂载插件组件，避免提前 emit 事件丢失 */
  const viewReady = ref(false);

  /**
   * 注册子输入框事件监听（必须在插件组件挂载前完成）
   *
   * 背景：插件组件 onMounted 会通过 emit('sub-input-set') 通知显示子输入框，
   * Tauri 事件为「先监听后接收」，组件若在监听注册前 emit 事件会被丢弃，
   * 导致子输入框时有时无。此处集中注册并作为 viewReady 门控。
   */
  async function setupSubInputListeners(): Promise<void> {
    await Promise.all([
      listenOwned<{ placeholder?: string, isFocus?: boolean }>('sub-input-set', (event) => {
        subInputVisible.value = true;
        if (event.payload.placeholder)
          subInputPlaceholder.value = event.payload.placeholder;
        if (event.payload.isFocus !== false) {
          nextTick(() => subInputRef.value?.focus());
        }
      }),
      listenOwned('sub-input-remove', () => {
        subInputVisible.value = false;
        subInputValue.value = '';
      }),
      listenOwned<{ text: string }>('sub-input-set-value', (event) => {
        subInputValue.value = event.payload.text;
      }),
      listenOwned('sub-input-focus', () => subInputRef.value?.focus()),
      listenOwned('sub-input-blur', () => subInputRef.value?.blur()),
      listenOwned('sub-input-select', () => {
        subInputRef.value?.focus();
        subInputRef.value?.select();
      }),
    ]);
  }

  /** 子输入框值变化时发送事件 */
  function setupSubInputValueWatch(): void {
    watch(subInputValue, (text) => {
      void emit('sub-input-change', { text, pluginId: getPluginId() }).catch((error: unknown) =>
        logger.warn('pluginView', '子输入同步失败', error),
      );
    });
  }

  /** 清理子输入框 Tauri 事件监听 */
  function cleanupSubInputListeners(): void {
    resources.dispose();
  }

  /** 插件切换时重置子输入框 UI 状态 */
  function resetSubInputUi(): void {
    subInputVisible.value = false;
    subInputValue.value = '';
    subInputPlaceholder.value = t('pluginView.subInputPlaceholder');
  }

  return {
    subInputVisible,
    subInputValue,
    subInputPlaceholder,
    subInputRef,
    viewReady,
    setupSubInputListeners,
    setupSubInputValueWatch,
    cleanupSubInputListeners,
    resetSubInputUi,
  };
}
