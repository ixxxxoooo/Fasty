<!-- @author ixxxxoooo -->
<!-- Hash 计算器 — MD5 / SHA-1 / SHA-256 / SHA-512，大写输出开关，逐行复制（对齐原型） -->
<script setup lang="ts">
import { Check, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import AppSwitch from '@/components/common/AppSwitch.vue';
import PluginEmptyState from '@/components/common/PluginEmptyState.vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

interface HashResult {
  algorithm: string
  label: string
  value: string
}

/** 输入停顿多久后开始计算 */
const COMPUTE_DEBOUNCE_MS = 300;

const ALGORITHMS = [
  { key: 'md5', label: 'MD5' },
  { key: 'sha1', label: 'SHA-1' },
  { key: 'sha256', label: 'SHA-256' },
  { key: 'sha512', label: 'SHA-512' },
] as const;

const pluginData = inject<Record<string, string>>('pluginData', {});
const { copiedField, copyText } = useCopyFeedback();

const input = ref('');
const upper = ref(false);
const results = ref<HashResult[]>([]);
const isComputing = ref(false);
let computeTimer: ReturnType<typeof setTimeout> | null = null;
let computeSeq = 0;

/** 展示用结果：大写开关只影响显示，不重算 */
const rows = computed(() => results.value.map(r => ({ ...r, text: upper.value ? r.value.toUpperCase() : r.value })));

async function computeAll(): Promise<void> {
  const text = input.value;
  const seq = ++computeSeq;
  if (!text) {
    results.value = [];
    isComputing.value = false;
    return;
  }
  isComputing.value = true;
  try {
    const next: HashResult[] = [];
    for (const alg of ALGORITHMS) {
      const r = (await fasty.tools.computeHash(text, alg.key)) as { success: boolean, data: string };
      if (r.success)
        next.push({ algorithm: alg.key, label: alg.label, value: r.data });
    }
    if (seq === computeSeq)
      results.value = next;
  }
  catch (e: unknown) {
    logger.error('hash', '计算失败', e);
  }
  finally {
    if (seq === computeSeq)
      isComputing.value = false;
  }
}

watch(input, (value) => {
  pluginData.content = value;
  if (computeTimer)
    clearTimeout(computeTimer);
  computeTimer = setTimeout(() => void computeAll(), COMPUTE_DEBOUNCE_MS);
});

onMounted(() => {
  if (pluginData.content)
    input.value = pluginData.content;
});

onUnmounted(() => {
  computeSeq++;
  if (computeTimer)
    clearTimeout(computeTimer);
});
</script>

<template>
  <div class="hash-calc pl-pad">
    <div class="pl-field">
      <span>{{ $t('hash.inputLabel') }}</span>
      <textarea
        v-model="input"
        class="pl-ta hash-input"
        spellcheck="false"
        :placeholder="$t('hash.inputPlaceholder')"
      />
    </div>

    <label class="pl-opt"><AppSwitch v-model="upper" /><span>{{ $t('hash.uppercase') }}</span></label>

    <div v-if="rows.length > 0" class="pl-list">
      <div v-for="r in rows" :key="r.algorithm" class="pl-item">
        <span class="pl-chip accent">{{ r.label }}</span>
        <code>{{ r.text }}</code>
        <button
          type="button"
          class="pl-ibtn"
          :class="{ ok: copiedField === r.algorithm }"
          :title="$t('hash.copy')"
          @click="copyText(r.text, r.algorithm)"
        >
          <Check v-if="copiedField === r.algorithm" :size="14" />
          <Copy v-else :size="14" />
        </button>
      </div>
    </div>
    <PluginEmptyState v-else>
      {{ isComputing ? $t('hash.computing') : $t('hash.autoComputeHint') }}
    </PluginEmptyState>
  </div>
</template>

<style scoped>
/* 输入框固定高度，剩余空间留给结果列表 */
.hash-input {
  min-height: 88px;
}
</style>
