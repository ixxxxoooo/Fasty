// @author ixxxxoooo
// 简明英汉词典 — 在线增强（有道）：开关、详情加载、缓存与重试

import type { Ref } from 'vue';
import type { OnlineDetail } from '../types';
import { onUnmounted, ref, shallowRef, watch } from 'vue';
import { logger } from '@/utils/logger';
import { ONLINE_CACHE_LIMIT, ONLINE_ENABLED_KEY } from '../constants';
import { fetchYoudaoDetail } from '../youdaoApi';

export type OnlineState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export interface UseOnlineSwitchReturn {
  onlineEnabled: Ref<boolean>
  toggleOnline: () => void
}

export interface UseDictionaryOnlineReturn {
  detail: Ref<OnlineDetail | null>
  state: Ref<OnlineState>
  retry: () => void
}

/** 仅对英文词条请求在线详情（中文词条没有对应接口数据） */
const ENGLISH_WORD_RE = /^[a-z][a-z' -]*$/i;
/** 切换词条的轻防抖，避免方向键连按时连发请求 */
const LOAD_DEBOUNCE_MS = 150;

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ONLINE_ENABLED_KEY) !== 'false';
  }
  catch (e: unknown) {
    logger.warn('dictionary', '读取在线增强开关失败', e);
    return true;
  }
}

/** 在线增强开关（持久化到 localStorage；需先于搜索创建，避免循环依赖） */
export function useOnlineSwitch(): UseOnlineSwitchReturn {
  const onlineEnabled = ref(readEnabled());

  function toggleOnline(): void {
    onlineEnabled.value = !onlineEnabled.value;
    try {
      localStorage.setItem(ONLINE_ENABLED_KEY, String(onlineEnabled.value));
    }
    catch (e: unknown) {
      logger.warn('dictionary', '保存在线增强开关失败', e);
    }
  }

  return { onlineEnabled, toggleOnline };
}

export function useDictionaryOnline(word: Ref<string | null>, onlineEnabled: Ref<boolean>): UseDictionaryOnlineReturn {
  const detail = shallowRef<OnlineDetail | null>(null);
  const state = ref<OnlineState>('idle');
  const cache = new Map<string, OnlineDetail | null>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** 请求序号：丢弃过期响应 */
  let seq = 0;

  function remember(key: string, value: OnlineDetail | null): void {
    if (cache.size >= ONLINE_CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined)
        cache.delete(oldest);
    }
    cache.set(key, value);
  }

  async function load(target: string): Promise<void> {
    const key = target.toLowerCase();
    const current = ++seq;
    if (cache.has(key)) {
      detail.value = cache.get(key) ?? null;
      state.value = detail.value ? 'ready' : 'empty';
      return;
    }
    state.value = 'loading';
    try {
      const result = await fetchYoudaoDetail(target);
      remember(key, result);
      if (current !== seq)
        return;
      detail.value = result;
      state.value = result ? 'ready' : 'empty';
    }
    catch (e: unknown) {
      logger.warn('dictionary', `获取在线词典详情失败: ${target}`, e);
      if (current !== seq)
        return;
      detail.value = null;
      state.value = 'error';
    }
  }

  function schedule(): void {
    if (timer)
      clearTimeout(timer);
    const target = word.value?.trim() ?? '';
    seq += 1;
    if (!onlineEnabled.value || !target || !ENGLISH_WORD_RE.test(target)) {
      detail.value = null;
      state.value = 'idle';
      return;
    }
    timer = setTimeout(() => {
      void load(target);
    }, LOAD_DEBOUNCE_MS);
  }

  function retry(): void {
    const target = word.value?.trim() ?? '';
    if (target)
      cache.delete(target.toLowerCase());
    schedule();
  }

  watch([word, onlineEnabled], schedule, { immediate: true });

  onUnmounted(() => {
    seq += 1;
    if (timer)
      clearTimeout(timer);
  });

  return { detail, state, retry };
}
