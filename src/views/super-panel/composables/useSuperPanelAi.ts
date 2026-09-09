// @author ixxxxoooo
// 超级面板 AI 翻译 composable — 快速翻译与 AI 深度翻译

import type { ComputedRef, Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import type { InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { logger } from '@/utils/logger';

export interface UseSuperPanelAiOptions {
  selectedText: Ref<string>
  inlineAction: Ref<InlineActionResult | null>
  detectedIsEnglish: ComputedRef<boolean>
  adjustWindowHeight: () => void | Promise<void>
  t: ComposerTranslation
}

export function useSuperPanelAi(options: UseSuperPanelAiOptions) {
  const { selectedText, inlineAction, detectedIsEnglish, adjustWindowHeight, t } = options;

  /** 执行常规快速翻译（轻量内置引擎） */
  async function runQuickTranslate() {
    const text = selectedText.value.trim();
    if (!text || inlineAction.value?.isLoading)
      return;

    inlineAction.value = {
      type: 'translate',
      title: t('superPanel.action.quickTranslateResult'),
      content: t('superPanel.action.translatingText'),
      isLoading: true,
      engine: 'quick',
    };
    adjustWindowHeight();

    try {
      const fromLang = detectedIsEnglish.value ? 'en' : 'zh-CN';
      const toLang = detectedIsEnglish.value ? 'zh-CN' : 'en';
      const translated = await invoke<string>('translate_text', {
        text,
        from: fromLang,
        to: toLang,
      });
      inlineAction.value.content = translated;
      inlineAction.value.isLoading = false;
    }
    catch (err) {
      logger.error('super-panel', `快速翻译失败: ${err}`);
      inlineAction.value.content = t('superPanel.action.translateFailed');
      inlineAction.value.isLoading = false;
      inlineAction.value.error = String(err);
    }
    finally {
      adjustWindowHeight();
    }
  }

  /** 执行 AI 深度翻译（大模型智能翻译） */
  async function runAiTranslate() {
    const text = selectedText.value.trim();
    if (!text || inlineAction.value?.isLoading)
      return;

    inlineAction.value = {
      type: 'translate',
      title: t('superPanel.action.aiTranslateResult'),
      content: t('superPanel.action.translatingText'),
      isLoading: true,
      engine: 'ai',
    };
    adjustWindowHeight();

    let hasAiConfig = false;
    try {
      const aiConfig = await invoke<{
        enabled?: boolean
        provider?: string
        has_api_key?: boolean
        api_key_masked?: string
      }>('ai_get_config');
      const isOllama = aiConfig?.provider === 'ollama';
      const hasKey = !!aiConfig?.has_api_key;
      hasAiConfig = !!(aiConfig && aiConfig.enabled !== false && (hasKey || isOllama));
    }
    catch (e: unknown) {
      logger.debug('super-panel', '读取 AI 配置失败', e);
      hasAiConfig = false;
    }

    if (!hasAiConfig) {
      inlineAction.value = {
        type: 'translate',
        title: t('superPanel.action.aiTranslateResult'),
        content: t('superPanel.action.aiNotConfiguredDesc'),
        isLoading: false,
        showAiConfigBtn: true,
        engine: 'ai',
      };
      adjustWindowHeight();
      return;
    }

    const isEnglish = detectedIsEnglish.value;
    const target = isEnglish ? 'Chinese' : 'English';
    const systemPrompt = `You are a professional native translator. Translate the given text into fluent ${target}. Output ONLY the direct translation without any explanation, notes, or markdown quotes.`;

    try {
      const res = await invoke<{ role: string, content: string | null }>('ai_chat', {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: text },
        ],
      });
      if (res?.content) {
        inlineAction.value.content = res.content.trim();
        inlineAction.value.isLoading = false;
      }
      else {
        throw new Error('AI 返回空内容');
      }
    }
    catch (err) {
      logger.warn('super-panel', `AI 翻译失败: ${err}`);
      inlineAction.value.content = t('superPanel.action.translateFailed');
      inlineAction.value.isLoading = false;
      inlineAction.value.error = String(err);
      if (String(err).includes('未配置') || String(err).includes('API Key') || String(err).includes('not configured')) {
        inlineAction.value.showAiConfigBtn = true;
      }
    }
    finally {
      adjustWindowHeight();
    }
  }

  /** 切换翻译模式 */
  function handleSwitchTranslateEngine(engine: 'quick' | 'ai') {
    if (engine === 'ai') {
      void runAiTranslate();
    }
    else {
      void runQuickTranslate();
    }
  }

  async function navigateToAiSettings() {
    await getCurrentWindow().hide();
    const { emitTo } = await import('@tauri-apps/api/event');
    await emitTo('launcher', 'super-panel-navigate', {
      pluginId: 'settings',
      query: { tab: 'ai', from: 'super-panel' },
    });
    try {
      await invoke('show_main_window');
    }
    catch (e) {
      logger.warn('super-panel', '显示主窗口失败', e);
    }
  }

  return {
    runQuickTranslate,
    runAiTranslate,
    handleSwitchTranslateEngine,
    navigateToAiSettings,
  };
}
