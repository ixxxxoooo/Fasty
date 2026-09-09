// @author ixxxxoooo
// Launcher 焦点管理 — 搜索框聚焦与容器点击处理

import type { RouteLocationNormalizedLoaded } from 'vue-router';
import type SearchInput from '@/components/search/SearchInput.vue';
import { nextTick, ref } from 'vue';

export function useLauncherFocus(route: RouteLocationNormalizedLoaded) {
  const searchInputRef = ref<InstanceType<typeof SearchInput> | null>(null);

  /**
   * 高可用搜索框聚焦保障（多层兜底，确保唤醒与点击时 100% 获得输入焦点）
   * @param selectAll 是否全选已有文本
   */
  function focusSearchInput(selectAll = false) {
    if (route.path !== '/')
      return;

    nextTick(() => {
      if (route.path !== '/')
        return;
      searchInputRef.value?.focus();
      if (selectAll) {
        searchInputRef.value?.select();
      }
    });
    setTimeout(() => {
      if (route.path !== '/')
        return;
      searchInputRef.value?.focus();
      if (selectAll) {
        searchInputRef.value?.select();
      }
    }, 30);
  }

  /** 窗口获得系统焦点时的处理函数 */
  function onWindowFocus() {
    if (route.path === '/') {
      focusSearchInput();
    }
  }

  /** 点击主界面背景空白区时自动让搜索输入框获焦 */
  function handleContainerClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, [data-interactive]')) {
      return;
    }
    focusSearchInput();
  }

  return {
    searchInputRef,
    focusSearchInput,
    handleContainerClick,
    onWindowFocus,
  };
}
