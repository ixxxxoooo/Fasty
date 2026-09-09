// @author ixxxxoooo
// 翻译助手 — 引擎选择与 AI 配置

import type { Ref } from 'vue';
import type { AiStyle, EngineMode } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { logger } from '@/utils/logger';

export interface UseTranslatorEngineReturn {
  engine: Ref<EngineMode>
  aiStyle: Ref<AiStyle>
  aiAvailable: Ref<boolean>
  showAiConfigDialog: Ref<boolean>
  checkAiAvailability: () => Promise<void>
  selectEngine: (mode: EngineMode) => void
  goToSettings: () => Promise<void>
}

export function useTranslatorEngine(): UseTranslatorEngineReturn {
  const router = useRouter();

  const engine = ref<EngineMode>('free');
  const aiStyle = ref<AiStyle>('direct');
  const aiAvailable = ref(false);
  const showAiConfigDialog = ref(false);

  async function checkAiAvailability(): Promise<void> {
    try {
      const config = await invoke<{
        has_api_key?: boolean
        api_key_masked?: string
        provider?: string
        enabled?: boolean
      }>('ai_get_config');
      aiAvailable.value = Boolean(config?.has_api_key && config?.enabled !== false);
    }
    catch (e: unknown) {
      logger.debug('translator', '检查 AI 可用性失败', e);
      aiAvailable.value = false;
    }
  }

  function selectEngine(mode: EngineMode): void {
    if (mode === 'ai' && !aiAvailable.value) {
      showAiConfigDialog.value = true;
      return;
    }
    engine.value = mode;
  }

  async function goToSettings(): Promise<void> {
    showAiConfigDialog.value = false;
    try {
      const { emit } = await import('@tauri-apps/api/event');
      await emit('super-panel-navigate', { pluginId: 'settings', query: { tab: 'ai' } });
      await router.push('/settings');
    }
    catch (e: unknown) {
      logger.debug('translator', '导航到设置页失败，直接跳转', e);
      await router.push('/settings');
    }
  }

  onMounted(() => {
    void checkAiAvailability();
  });

  return {
    engine,
    aiStyle,
    aiAvailable,
    showAiConfigDialog,
    checkAiAvailability,
    selectEngine,
    goToSettings,
  };
}
