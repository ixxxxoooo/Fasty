// @author ixxxxoooo
// 搜索过滤：关键词匹配与置顶/时间排序

import type { Ref } from 'vue';
import type { MemoNote } from '../types';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getNoteDisplayTitle } from '../memoUtils';

export interface UseMemoSearchOptions {
  notes: Ref<MemoNote[]>
  activeId: Ref<string | null>
}

export function useMemoSearch(options: UseMemoSearchOptions) {
  const { notes, activeId } = options;
  const { t } = useI18n();

  const searchQuery = ref('');

  /** 过滤并排序后的列表（置顶优先，再按更新时间倒序） */
  const filteredNotes = computed(() => {
    const q = searchQuery.value.trim().toLowerCase();
    let list = [...notes.value];
    if (q) {
      list = list.filter(
        n =>
          (n.title && n.title.toLowerCase().includes(q))
          || (n.content && n.content.toLowerCase().includes(q))
          || getNoteDisplayTitle(n, t('memo.untitled')).toLowerCase().includes(q),
      );
    }
    list.sort((a, b) => {
      if (a.pinned !== b.pinned)
        return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
    return list;
  });

  /** 列表变化时确保选中项有效 */
  watch(filteredNotes, (list) => {
    if (activeId.value && !list.some(n => n.id === activeId.value)) {
      activeId.value = list[0]?.id ?? null;
    }
  });

  return {
    searchQuery,
    filteredNotes,
  };
}

export type MemoSearchReturn = ReturnType<typeof useMemoSearch>;
