<!-- @author ixxxxoooo -->
<!-- Base64 编解码 — 输入 | 输出双栏，实时转换（对齐原型） -->
<script setup lang="ts">
import { ArrowRightLeft, Check, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

interface Base64Result {
  success: boolean
  data: string
  error?: string
}

const route = useRoute();
const { t } = useI18n();
const { copiedField, copyText } = useCopyFeedback();

/** 插件数据共享（分离窗口时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const output = ref('');
const error = ref<string | null>(null);
const mode = ref<'encode' | 'decode'>('encode');

/** 防止慢请求覆盖新结果的自增序号 */
let runSeq = 0;

const hasResult = computed(() => !!input.value.trim() && !error.value);

/** 执行当前模式的转换（后端 Rust 实现） */
async function transform(): Promise<void> {
  const seq = ++runSeq;
  const text = input.value;
  if (!text.trim()) {
    output.value = '';
    error.value = null;
    return;
  }
  const isEncode = mode.value === 'encode';
  try {
    const call = isEncode ? fasty.tools.base64Encode : fasty.tools.base64Decode;
    const result = (await call(text)) as Base64Result;
    if (seq !== runSeq)
      return;
    if (result.success) {
      output.value = result.data;
      error.value = null;
    }
    else {
      output.value = '';
      error.value = result.error ?? t(isEncode ? 'base64.encodeFailed' : 'base64.decodeFailed');
    }
  }
  catch (e: unknown) {
    if (seq !== runSeq)
      return;
    logger.warn('base64-codec', 'Base64 转换失败', e);
    output.value = '';
    error.value = e instanceof Error ? e.message : t(isEncode ? 'base64.encodeFailed' : 'base64.decodeFailed');
  }
}

/** 交换：输出作为新输入，并切换到相反模式 */
function swap(): void {
  const next = output.value;
  mode.value = mode.value === 'encode' ? 'decode' : 'encode';
  input.value = next;
}

function clear(): void {
  input.value = '';
}

watch([input, mode], () => {
  pluginData.content = input.value;
  void transform();
});

useKeyboard([
  {
    key: 't',
    meta: true,
    shift: true,
    handler: () => (mode.value = mode.value === 'encode' ? 'decode' : 'encode'),
    fireInInput: true,
  },
  { key: 'Enter', meta: true, handler: () => void copyText(output.value, 'out'), fireInInput: true },
]);

onMounted(() => {
  const initial
    = pluginData.content
      || (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
      || (typeof route.query.text === 'string' ? route.query.text : '');
  if (initial)
    input.value = initial;
});
</script>

<template>
  <div class="pl-root">
    <div class="pl-toolbar">
      <div class="pl-seg" role="group">
        <button type="button" :class="{ on: mode === 'encode' }" @click="mode = 'encode'">
          {{ $t('base64.encode') }}
        </button>
        <button type="button" :class="{ on: mode === 'decode' }" @click="mode = 'decode'">
          {{ $t('base64.decode') }}
        </button>
      </div>
      <button type="button" class="pl-btn" :title="$t('base64.switchMode')" @click="swap">
        <ArrowRightLeft :size="14" />
        {{ $t('base64.swap') }}
      </button>
      <button
        type="button"
        class="pl-btn"
        :disabled="!output"
        :title="$t('base64.transformShortcut')"
        @click="copyText(output, 'out')"
      >
        <Check v-if="copiedField === 'out'" :size="14" />
        <Copy v-else :size="14" />
        {{ $t('base64.copy') }}
      </button>
      <button type="button" class="pl-btn ghost" :disabled="!input" @click="clear">
        {{ $t('base64.clear') }}
      </button>
      <span class="pl-grow" />
      <span v-if="hasResult" class="pl-chip ok">{{ $t('base64.ok') }}</span>
      <span v-else-if="error" class="pl-chip bad">{{ error }}</span>
    </div>

    <div class="pl-panes">
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ $t('base64.input') }}
        </div>
        <textarea
          v-model="input"
          spellcheck="false"
          :placeholder="mode === 'encode' ? $t('base64.encodePlaceholder') : $t('base64.decodePlaceholder')"
        />
      </div>
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ $t('base64.output') }}
        </div>
        <pre :class="{ err: !!error }">{{ error ?? output }}</pre>
      </div>
    </div>

    <div class="pl-foot">
      <span>{{ $t('base64.inputChars', { n: input.length }) }}</span>
      <span>{{ $t('base64.outputChars', { n: output.length }) }}</span>
    </div>
  </div>
</template>
