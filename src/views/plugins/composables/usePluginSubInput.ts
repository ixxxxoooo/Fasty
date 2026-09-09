// @author ixxxxoooo
// 子输入框 — Tauri 事件监听、值同步与 viewReady 门控

import { emit, listen } from '@tauri-apps/api/event';
import { nextTick, provide, ref, watch } from 'vue';

export function usePluginSubInput(t: (key: string) => string) {
  const subInputVisible = ref(false);
  const subInputValue = ref('');
  const subInputPlaceholder = ref(t('pluginView.subInputPlaceholder'));
  const subInputRef = ref<HTMLInputElement | null>(null);

  /** 向插件提供子输入框引用 */
  provide('subInputRef', subInputRef);
  provide('subInputValue', subInputValue);

  /** 子输入框事件监听器 */
  let subInputUnlisteners: (() => void)[] = [];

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
    const [unSet, unRemove, unSetVal, unFocus, unBlur, unSelect] = await Promise.all([
      listen<{ placeholder?: string, isFocus?: boolean }>('sub-input-set', (event) => {
        subInputVisible.value = true;
        if (event.payload.placeholder)
          subInputPlaceholder.value = event.payload.placeholder;
        if (event.payload.isFocus !== false) {
          nextTick(() => subInputRef.value?.focus());
        }
      }),
      listen('sub-input-remove', () => {
        subInputVisible.value = false;
        subInputValue.value = '';
      }),
      listen<{ text: string }>('sub-input-set-value', (event) => {
        subInputValue.value = event.payload.text;
      }),
      listen('sub-input-focus', () => subInputRef.value?.focus()),
      listen('sub-input-blur', () => subInputRef.value?.blur()),
      listen('sub-input-select', () => {
        subInputRef.value?.focus();
        subInputRef.value?.select();
      }),
    ]);
    subInputUnlisteners.push(unSet, unRemove, unSetVal, unFocus, unBlur, unSelect);
  }

  /** 子输入框值变化时发送事件 */
  function setupSubInputValueWatch(): void {
    watch(subInputValue, (text) => {
      void emit('sub-input-change', { text });
    });
  }

  /** 清理子输入框 Tauri 事件监听 */
  function cleanupSubInputListeners(): void {
    subInputUnlisteners.forEach(fn => fn());
    subInputUnlisteners = [];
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
