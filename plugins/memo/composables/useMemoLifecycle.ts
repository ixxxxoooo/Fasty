// @author ixxxxoooo
// 生命周期：数据加载、自动保存心跳、卸载清理与 TipTap destroy

import type { Ref } from 'vue';
import type { MemoNote } from '../types';
import { onMounted, onUnmounted } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { AUTO_SAVE_HEARTBEAT_MS } from '../constants';

export interface UseMemoLifecycleOptions {
  notes: Ref<MemoNote[]>
  activeId: Ref<string | null>
  isDirty: Ref<boolean>
  isSpeaking: Ref<boolean>
  filteredNotes: Ref<MemoNote[]>
  loadData: () => Promise<void>
  saveDataNow: () => Promise<void>
  flushCurrentEditorToNote: () => void
  destroyEditor: () => void
  clearAutoSaveDebounceTimer: () => void
  handleBeforeUnload: () => void
}

export function useMemoLifecycle(options: UseMemoLifecycleOptions) {
  const {
    notes,
    activeId,
    isDirty,
    isSpeaking,
    filteredNotes,
    loadData,
    saveDataNow,
    flushCurrentEditorToNote,
    destroyEditor,
    clearAutoSaveDebounceTimer,
    handleBeforeUnload,
  } = options;

  let disposed = false;
  let autoSaveHeartbeatTimer: ReturnType<typeof setInterval> | null = null;

  onMounted(() => {
    void loadData()
      .then(() => {
        if (disposed)
          return;
        if (notes.value.length && !activeId.value) {
          activeId.value = filteredNotes.value[0]?.id ?? null;
        }
      })
      .catch((error: unknown) => logger.error('memo', '备忘加载失败', error));

    // 3 秒轮询心跳定时器（确保打字不间断时也能每 3 秒稳定保存一次）
    autoSaveHeartbeatTimer = setInterval(() => {
      if (isDirty.value) {
        void saveDataNow();
      }
    }, AUTO_SAVE_HEARTBEAT_MS);

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
  });

  onUnmounted(async () => {
    disposed = true;
    // 销毁 TipTap 编辑器实例，防止内存泄漏（AGENTS.md 第 12 节）
    destroyEditor();

    clearAutoSaveDebounceTimer();
    if (autoSaveHeartbeatTimer) {
      clearInterval(autoSaveHeartbeatTimer);
    }
    window.removeEventListener('beforeunload', handleBeforeUnload);
    window.removeEventListener('pagehide', handleBeforeUnload);

    // 卸载前强制提交
    flushCurrentEditorToNote();
    if (isDirty.value) {
      void saveDataNow();
    }

    if (isSpeaking.value) {
      await fasty.tts.stop().catch((error: unknown) => logger.warn('memo', '停止朗读失败', error));
    }
  });
}
