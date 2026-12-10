// @author ixxxxoooo
// 应用更新状态 — 所有窗口共享同一份状态，由 Rust 的 `update-state` 事件驱动

import type { UnlistenFn } from '@tauri-apps/api/event';
import type { ComputedRef, Ref } from 'vue';
import type { UpdateState } from '@/services/tauri';
import { listen } from '@tauri-apps/api/event';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { applyUpdate, checkForUpdate, downloadUpdate, getUpdateState } from '@/services/tauri';
import { logger } from '@/utils/logger';

/** Rust 端广播状态变更的事件名 */
const UPDATE_STATE_EVENT = 'update-state';

/** 尚未从后端读取到状态时的占位 */
const INITIAL_STATE: UpdateState = {
  phase: 'idle',
  current_version: '',
  version: null,
  notes: null,
  percent: 0,
  error: null,
  error_stage: null,
};

/** 模块级共享状态：同一窗口内多个组件共用 */
const sharedState = ref<UpdateState>({ ...INITIAL_STATE });

export interface AppUpdate {
  state: Ref<UpdateState>
  /** 正在下载 / 校验 / 解包 */
  working: ComputedRef<boolean>
  /** 有可用新版本（已发现 / 下载中 / 已就绪） */
  hasUpdate: ComputedRef<boolean>
  check: () => Promise<void>
  download: () => Promise<void>
  apply: () => Promise<void>
}

/** 把调用失败转成界面上的错误状态 */
function failWith(stage: UpdateState['error_stage'], e: unknown): void {
  logger.warn('update', `更新操作失败: ${stage}`, e);
  sharedState.value = {
    ...sharedState.value,
    phase: 'error',
    error: e instanceof Error ? e.message : String(e),
    error_stage: stage,
  };
}

/** 读取后端状态；失败时保留当前状态 */
async function refresh(): Promise<void> {
  try {
    sharedState.value = await getUpdateState();
  }
  catch (e: unknown) {
    logger.warn('update', '读取更新状态失败', e);
  }
}

/**
 * 订阅更新状态并提供检查 / 下载 / 重启动作；组件卸载时自动取消订阅
 */
export function useAppUpdate(): AppUpdate {
  const cleanups: (() => void)[] = [];

  onMounted(async () => {
    await refresh();
    try {
      const unlisten: UnlistenFn = await listen<UpdateState>(UPDATE_STATE_EVENT, (event) => {
        sharedState.value = event.payload;
      });
      cleanups.push(unlisten);
    }
    catch (e: unknown) {
      logger.warn('update', '订阅更新状态失败', e);
    }
  });

  onUnmounted(() => {
    cleanups.forEach(fn => fn());
    cleanups.length = 0;
  });

  const working = computed(() => ['downloading', 'verifying', 'unpacking'].includes(sharedState.value.phase));
  const hasUpdate = computed(() =>
    ['found', 'downloading', 'verifying', 'unpacking', 'ready'].includes(sharedState.value.phase),
  );

  async function check(): Promise<void> {
    try {
      sharedState.value = await checkForUpdate();
    }
    catch (e: unknown) {
      failWith('check', e);
    }
  }

  async function download(): Promise<void> {
    try {
      sharedState.value = await downloadUpdate();
    }
    catch (e: unknown) {
      failWith('download', e);
    }
  }

  async function apply(): Promise<void> {
    try {
      await applyUpdate();
    }
    catch (e: unknown) {
      failWith('install', e);
    }
  }

  return { state: sharedState, working, hasUpdate, check, download, apply };
}

/** 测试用：重置共享状态 */
export function resetAppUpdateState(): void {
  sharedState.value = { ...INITIAL_STATE };
}
