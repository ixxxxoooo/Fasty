// @author ixxxxoooo
// 天气插件 — 子输入框联动（顶部快速城市搜索）

import type { Ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export interface UseWeatherSubInputOptions {
  searchQuery: Ref<string>
  onSearchInput: () => void
  t: (key: string) => string
}

export interface UseWeatherSubInputReturn {
  setupSubInput: () => Promise<void>
  cleanupSubInput: () => void
}

export function useWeatherSubInput(options: UseWeatherSubInputOptions): UseWeatherSubInputReturn {
  const { searchQuery, onSearchInput, t } = options;

  let subInputUnlisten: (() => void) | null = null;

  /** 注册子输入框回调 */
  async function setupSubInput(): Promise<void> {
    if (typeof fasty?.setSubInput !== 'function')
      return;

    try {
      subInputUnlisten = await fasty.setSubInput(
        ({ text }) => {
          searchQuery.value = text;
          onSearchInput();
        },
        t('weather.searchPlaceholder'),
        false,
      );
    }
    catch (e: unknown) {
      logger.debug('weather', '注册子输入框失败', e);
    }
  }

  /** 清理子输入框监听 */
  function cleanupSubInput(): void {
    if (subInputUnlisten) {
      subInputUnlisten();
      subInputUnlisten = null;
    }
    if (typeof fasty?.removeSubInput === 'function') {
      void fasty.removeSubInput();
    }
  }

  return {
    setupSubInput,
    cleanupSubInput,
  };
}
