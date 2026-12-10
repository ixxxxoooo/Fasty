<!-- @author ixxxxoooo -->
<!-- URL 编解码 — 输入 | 输出双栏，实时转换，支持组件级 / 完整 URL 编码（对齐原型） -->
<script setup lang="ts">
import { ArrowDownUp, Check, Copy } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { logger } from '@/utils/logger';

type Mode = 'encode' | 'decode';
type Scope = 'component' | 'full';

const pluginData = inject<Record<string, string>>('pluginData', {});
const { copiedField, copyText } = useCopyFeedback();

const input = ref('');
const mode = ref<Mode>('encode');
const scope = ref<Scope>('component');

watch(input, (v) => {
  pluginData.content = v;
});

/** 执行转换；失败时返回 error 供界面展示 */
const result = computed<{ text: string, error: boolean }>(() => {
  if (!input.value)
    return { text: '', error: false };
  try {
    if (mode.value === 'decode')
      return { text: decodeURIComponent(input.value), error: false };
    const text = scope.value === 'component' ? encodeURIComponent(input.value) : encodeURI(input.value);
    return { text, error: false };
  }
  catch (e: unknown) {
    logger.debug('url-codec', 'URL 转换失败', e);
    return { text: '', error: true };
  }
});

/** 输入看起来已被编码（含 %XX 且可解码出不同内容） */
const looksEncoded = computed(() => {
  try {
    return decodeURIComponent(input.value) !== input.value;
  }
  catch (e: unknown) {
    logger.debug('url-codec', '检测 URL 编码状态失败', e);
    return false;
  }
});

/** 交换：输出作为新输入，并切换到相反模式 */
function swap(): void {
  if (result.value.error)
    return;
  const next = result.value.text;
  mode.value = mode.value === 'encode' ? 'decode' : 'encode';
  input.value = next;
}

onMounted(() => {
  if (pluginData.content)
    input.value = pluginData.content;
  if (looksEncoded.value)
    mode.value = 'decode';
});
</script>

<template>
  <div class="pl-root">
    <div class="pl-toolbar">
      <div class="pl-seg" role="group">
        <button type="button" :class="{ on: mode === 'encode' }" @click="mode = 'encode'">
          {{ $t('urlCodec.encode') }}
        </button>
        <button type="button" :class="{ on: mode === 'decode' }" @click="mode = 'decode'">
          {{ $t('urlCodec.decode') }}
        </button>
      </div>
      <div v-if="mode === 'encode'" class="pl-seg" role="group">
        <button
          type="button"
          :class="{ on: scope === 'component' }"
          title="encodeURIComponent"
          @click="scope = 'component'"
        >
          {{ $t('urlCodec.scopeComponent') }}
        </button>
        <button type="button" :class="{ on: scope === 'full' }" title="encodeURI" @click="scope = 'full'">
          {{ $t('urlCodec.scopeFull') }}
        </button>
      </div>
      <button type="button" class="pl-btn" :title="$t('urlCodec.swap')" @click="swap">
        <ArrowDownUp :size="14" />
        {{ $t('urlCodec.swap') }}
      </button>
      <button type="button" class="pl-btn" :disabled="!result.text" @click="copyText(result.text, 'out')">
        <Check v-if="copiedField === 'out'" :size="14" />
        <Copy v-else :size="14" />
        {{ $t('urlCodec.copy') }}
      </button>
      <button type="button" class="pl-btn ghost" :disabled="!input" @click="input = ''">
        {{ $t('urlCodec.clear') }}
      </button>
      <span class="pl-grow" />
      <span v-if="input && result.error" class="pl-chip bad">{{ $t('urlCodec.formatError') }}</span>
      <span v-else-if="input && looksEncoded && mode === 'encode'" class="pl-chip warn">{{
        $t('urlCodec.detectedEncoded')
      }}</span>
      <span v-else-if="input" class="pl-chip ok">{{ $t('urlCodec.ok') }}</span>
    </div>

    <div class="pl-panes">
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ mode === 'encode' ? $t('urlCodec.originalText') : $t('urlCodec.encodedText') }}
        </div>
        <textarea
          v-model="input"
          spellcheck="false"
          :placeholder="
            mode === 'encode' ? $t('urlCodec.encodeInputPlaceholder') : $t('urlCodec.decodeInputPlaceholder')
          "
        />
      </div>
      <div class="pl-pane">
        <div class="pl-pane-label">
          {{ mode === 'encode' ? $t('urlCodec.encodeResult') : $t('urlCodec.decodeResult') }}
        </div>
        <pre :class="{ err: result.error }">{{
          result.error ? $t(mode === 'encode' ? 'urlCodec.encodeError' : 'urlCodec.decodeError') : result.text
        }}</pre>
      </div>
    </div>

    <div class="pl-foot">
      <span>{{ $t('base64.inputChars', { n: input.length }) }}</span>
      <span>{{ $t('base64.outputChars', { n: result.text.length }) }}</span>
    </div>
  </div>
</template>
