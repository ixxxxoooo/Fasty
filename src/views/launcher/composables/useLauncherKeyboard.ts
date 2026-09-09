// @author ixxxxoooo
// Launcher 键盘处理 — 快捷键与 Type-to-Search 全局按键捕获

import type { ComputedRef, Ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import type SearchInput from '@/components/search/SearchInput.vue';
import type { PastedImageData } from '@/components/search/SearchInput.vue';
import type { SearchItem } from '@/types';
import { useKeyboard } from '@/composables/useKeyboard';
import { useSearchStore } from '@/stores/search';

interface UseLauncherKeyboardOptions {
  route: RouteLocationNormalizedLoaded
  router: Router
  searchInputRef: Ref<InstanceType<typeof SearchInput> | null>
  showActionPanel: Ref<boolean>
  displayResults: ComputedRef<SearchItem[]>
  selectedItem: ComputedRef<SearchItem | null>
  pastedImage: Ref<PastedImageData | null>
  activateItem: (item: SearchItem) => Promise<void>
  clearPastedImage: () => void
  handleHideWindow: () => Promise<void>
  onWindowFocus: () => void
}

export function useLauncherKeyboard(options: UseLauncherKeyboardOptions) {
  const {
    route,
    router,
    searchInputRef,
    showActionPanel,
    displayResults,
    selectedItem,
    pastedImage,
    activateItem,
    clearPastedImage,
    handleHideWindow,
    onWindowFocus,
  } = options;

  const searchStore = useSearchStore();

  /**
   * 全局按键捕获转发（Type-to-Search）
   * 无论当前焦点在列表还是背景，只要敲击任何可输入字符或退格键，自动聚焦并录入搜索框
   */
  function handleGlobalKeyDown(event: KeyboardEvent) {
    if (route.path !== '/' || showActionPanel.value)
      return;

    const target = event.target as HTMLElement | null;
    const inputEl = searchInputRef.value?.getInputElement();

    // 若焦点已在搜索输入框，不干预原生输入
    if (target === inputEl)
      return;

    // 若焦点在其他输入表单元素，不干预
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }

    // 排除系统修饰键与组合键
    if (event.metaKey || event.ctrlKey || event.altKey)
      return;

    // 排除导航键与功能键
    if (
      event.key === 'ArrowUp'
      || event.key === 'ArrowDown'
      || event.key === 'ArrowLeft'
      || event.key === 'ArrowRight'
      || event.key === 'Enter'
      || event.key === 'Escape'
      || event.key === 'Tab'
      || event.key === 'Home'
      || event.key === 'End'
      || event.key === 'PageUp'
      || event.key === 'PageDown'
    ) {
      return;
    }

    const isPrintableChar = event.key.length === 1;
    const isImeComposing = event.key === 'Process' || event.isComposing;
    const isBackspace = event.key === 'Backspace';

    if (isPrintableChar || isImeComposing || isBackspace) {
      inputEl?.focus();

      if (isBackspace) {
        if (searchStore.query.length > 0) {
          event.preventDefault();
          searchStore.query = searchStore.query.slice(0, -1);
        }
      }
      else if (isPrintableChar && !isImeComposing) {
        event.preventDefault();
        searchStore.query += event.key;
      }
    }
  }

  /** 挂载全局按键与焦点监听（仅在激活且处于 Launcher 时生效） */
  function registerGlobalListeners() {
    window.removeEventListener('keydown', handleGlobalKeyDown, true);
    window.removeEventListener('focus', onWindowFocus);
    window.addEventListener('keydown', handleGlobalKeyDown, true);
    window.addEventListener('focus', onWindowFocus);
  }

  /** 注销全局按键与焦点监听 */
  function unregisterGlobalListeners() {
    window.removeEventListener('keydown', handleGlobalKeyDown, true);
    window.removeEventListener('focus', onWindowFocus);
  }

  /** 构建键盘快捷键列表 */
  const shortcuts = [
    {
      key: 'ArrowDown',
      skipWhen: () => showActionPanel.value || route.path !== '/',
      handler: () => {
        const max = displayResults.value.length - 1;
        if (max < 0)
          return;
        if (searchStore.selectedIndex < max)
          searchStore.selectedIndex++;
      },
      fireInInput: true,
    },
    {
      key: 'ArrowUp',
      skipWhen: () => showActionPanel.value || route.path !== '/',
      handler: () => {
        if (searchStore.selectedIndex > 0)
          searchStore.selectedIndex--;
      },
      fireInInput: true,
    },
    {
      key: 'Enter',
      skipWhen: () => showActionPanel.value || route.path !== '/',
      handler: () => {
        if (selectedItem.value) {
          void activateItem(selectedItem.value);
        }
      },
      fireInInput: true,
    },
    {
      key: 'Escape',
      skipWhen: () => showActionPanel.value || route.path !== '/',
      fireInInput: true,
      handler: () => {
        if (pastedImage.value) {
          clearPastedImage();
        }
        else if (searchStore.query) {
          searchStore.clearSearch();
          searchInputRef.value?.focus();
        }
        else {
          void handleHideWindow();
        }
      },
    },
    {
      key: 'k',
      meta: true,
      skipWhen: () => route.path !== '/',
      handler: () => {
        showActionPanel.value = !showActionPanel.value;
      },
    },
    {
      key: ',',
      meta: true,
      skipWhen: () => route.path !== '/',
      handler: () => {
        router.push('/settings');
      },
    },
  ];

  /** 注册全局键盘快捷键 */
  useKeyboard(shortcuts);

  return {
    registerGlobalListeners,
    unregisterGlobalListeners,
  };
}
