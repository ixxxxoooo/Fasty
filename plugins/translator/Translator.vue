<!-- @author ixxxxoooo -->
<!-- 翻译助手 — 多源翻译 + 词典 + 历史记录 -->
<script setup lang="ts">
import { inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import TranslatorAiConfigDialog from './components/TranslatorAiConfigDialog.vue';
import TranslatorAiStyleBar from './components/TranslatorAiStyleBar.vue';
import TranslatorCompareGrid from './components/TranslatorCompareGrid.vue';
import TranslatorHistoryDrawer from './components/TranslatorHistoryDrawer.vue';
import TranslatorInputCard from './components/TranslatorInputCard.vue';
import TranslatorQuickLangStrip from './components/TranslatorQuickLangStrip.vue';
import TranslatorResultCard from './components/TranslatorResultCard.vue';
import TranslatorTopBar from './components/TranslatorTopBar.vue';
import { useTranslatorClipboard } from './composables/useTranslatorClipboard';
import { useTranslatorDictionary } from './composables/useTranslatorDictionary';
import { useTranslatorEngine } from './composables/useTranslatorEngine';
import { useTranslatorHistory } from './composables/useTranslatorHistory';
import { useTranslatorLanguages } from './composables/useTranslatorLanguages';
import { useTranslatorTranslate } from './composables/useTranslatorTranslate';
import { useTranslatorTts } from './composables/useTranslatorTts';

const { t } = useI18n();
const route = useRoute();
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const result = ref('');
const compareFreeResult = ref('');
const compareAiResult = ref('');

const {
  sourceLang,
  targetLang,
  quickLangs,
  sourceLangOptions,
  targetLangOptions,
  effectiveSource,
  effectiveTarget,
  isSingleEnglishWord,
  swapLangs,
} = useTranslatorLanguages({ input, result, t });

const { engine, aiStyle, aiAvailable, showAiConfigDialog, selectEngine, goToSettings } = useTranslatorEngine();

const { dictEntry, fetchDictionary, clearDictEntry, playAudioUrl } = useTranslatorDictionary();

const { historyList, showHistoryDrawer, loadHistory, saveToHistory, clearHistory, restoreHistory }
  = useTranslatorHistory({
    effectiveSource,
    effectiveTarget,
    t,
    input,
    result,
  });

const { copiedField, pasteFromClipboard, copyText } = useTranslatorClipboard({ input });
const { speakingField, speakText } = useTranslatorTts();

const { isTranslating } = useTranslatorTranslate({
  input,
  result,
  engine,
  aiStyle,
  sourceLang,
  targetLang,
  effectiveSource,
  effectiveTarget,
  isSingleEnglishWord,
  aiAvailable,
  showAiConfigDialog,
  compareFreeResult,
  compareAiResult,
  fetchDictionary,
  clearDictEntry,
  saveToHistory,
  pluginData,
  t,
});

function applyIncomingContent(): void {
  const incoming
    = (route?.query?.text as string) || (route?.query?.initialContent as string) || pluginData.content || '';
  if (incoming && incoming !== input.value) {
    input.value = incoming;
  }
}

function clearAll(): void {
  input.value = '';
  result.value = '';
}

function toggleHistory(): void {
  showHistoryDrawer.value = !showHistoryDrawer.value;
}

onMounted(() => {
  applyIncomingContent();
  loadHistory();
});

watch(
  () => [route?.query?.text, route?.query?.initialContent, pluginData.content],
  () => {
    applyIncomingContent();
  },
);
</script>

<template>
  <div class="translator-container">
    <TranslatorTopBar
      v-model:source-lang="sourceLang"
      v-model:target-lang="targetLang"
      :source-lang-options="sourceLangOptions"
      :target-lang-options="targetLangOptions"
      :engine="engine"
      :ai-available="aiAvailable"
      :show-history-drawer="showHistoryDrawer"
      @swap-langs="swapLangs"
      @select-engine="selectEngine"
      @toggle-history="toggleHistory"
      @clear-all="clearAll"
    />

    <TranslatorAiStyleBar v-if="engine === 'ai' || engine === 'compare'" v-model:ai-style="aiStyle" />

    <TranslatorQuickLangStrip v-model:target-lang="targetLang" :quick-langs="quickLangs" />

    <main class="t-main-layout">
      <TranslatorInputCard
        v-model:input="input"
        :speaking-field="speakingField"
        @speak="speakText(input, 'input')"
        @paste="pasteFromClipboard"
      />

      <TranslatorCompareGrid
        v-if="engine === 'compare'"
        :compare-free-result="compareFreeResult"
        :compare-ai-result="compareAiResult"
        :ai-style="aiStyle"
        :is-translating="isTranslating"
        :copied-field="copiedField"
        @speak-free="speakText(compareFreeResult, 'compareFree')"
        @speak-ai="speakText(compareAiResult, 'compareAi')"
        @copy-free="copyText(compareFreeResult, 'compareFree')"
        @copy-ai="copyText(compareAiResult, 'compareAi')"
      />

      <TranslatorResultCard
        v-else
        :engine="engine"
        :ai-style="aiStyle"
        :result="result"
        :is-translating="isTranslating"
        :copied-field="copiedField"
        :speaking-field="speakingField"
        :dict-entry="dictEntry"
        @speak="speakText(result, 'result')"
        @copy="copyText(result, 'result')"
        @play-audio="playAudioUrl"
      />
    </main>

    <TranslatorAiConfigDialog
      :visible="showAiConfigDialog"
      @close="showAiConfigDialog = false"
      @go-to-settings="goToSettings"
    />

    <TranslatorHistoryDrawer
      :visible="showHistoryDrawer"
      :history-list="historyList"
      @close="showHistoryDrawer = false"
      @clear="clearHistory"
      @restore="restoreHistory"
    />
  </div>
</template>

<style scoped>
.translator-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px 14px;
  gap: 8px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  box-sizing: border-box;
  position: relative;
  overflow: hidden;
}

.t-main-layout {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow: hidden;
}
</style>
