// @author ixxxxoooo
// 简明英汉词典 — 外部参数同步（路由 query / 子输入框 / pluginData）

import type { Ref } from 'vue';
import { onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';

export interface UseDictionaryExternalSyncOptions {
  searchWord: Ref<string>
  doSearch: (query: string, addToHist?: boolean) => Promise<void>
  focusInput: () => void
  pluginData: Record<string, string>
}

export function useDictionaryExternalSync(options: UseDictionaryExternalSyncOptions): void {
  const { searchWord, doSearch, focusInput, pluginData } = options;
  const route = useRoute();

  /** 从外部来源同步搜索词并触发查询 */
  function syncInputFromExternal(): void {
    const externalWord
      = (route?.query?.word as string)
        || (route?.query?.text as string)
        || (route?.query?.initialContent as string)
        || pluginData.content
        || pluginData.word
        || '';

    if (externalWord && externalWord.trim() !== searchWord.value) {
      searchWord.value = externalWord.trim();
      doSearch(searchWord.value, true);
    }
  }

  watch(
    () => [route?.query?.word, route?.query?.text, route?.query?.initialContent, pluginData.content],
    () => {
      syncInputFromExternal();
    },
  );

  onMounted(() => {
    syncInputFromExternal();
    focusInput();
  });
}
