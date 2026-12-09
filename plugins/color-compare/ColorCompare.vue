<!-- @author ixxxxoooo -->
<!-- 颜色对比 — 识别颜色代码，支持多个颜色的亮度排序与 WCAG 对比度对比 -->
<script setup lang="ts">
import type { ContrastLevel, ParsedColor } from './types';
import { Check, Copy, Trash2, X } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  buildContrastPair,
  extractColorTokens,
  parseColors,
  parseColorToken,
  relativeLuminance,
  sortByLuminance,
  toHslString,
  toRgbString,
} from './colorUtils';

const MAX_MATRIX_COLORS = 8;

const route = useRoute();
const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

const content = ref('');
const copiedKey = ref('');
const copyAllCopied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 输入内容变化同步到 pluginData（自动持久化） */
watch(content, (val) => {
  pluginData.content = val;
});

/** 识别出的颜色列表（按 hex 去重） */
const colors = computed(() => parseColors(content.value));

const tokensCount = computed(() => extractColorTokens(content.value).length);
const recognizedCount = computed(
  () => extractColorTokens(content.value).filter(token => parseColorToken(token) !== null).length,
);
const invalidCount = computed(() => tokensCount.value - recognizedCount.value);

/** 按亮度从深到浅排序（用于亮度排行） */
const sortedColors = computed(() => sortByLuminance(colors.value));

/** 颜色过多时不渲染全量对比矩阵，避免表格失控 */
const showMatrix = computed(() => colors.value.length >= 2 && colors.value.length <= MAX_MATRIX_COLORS);

/** 对比矩阵行：背景色 × 前景色 */
const matrixRows = computed(() => {
  if (!showMatrix.value)
    return [];
  return colors.value.map((bg) => {
    const cells = colors.value.map(fg => ({ fg, bg, ...buildContrastPair(fg, bg) }));
    return { bg, cells };
  });
});

/** 亮度百分比（0-100） */
function lumiPercent(color: ParsedColor): number {
  return relativeLuminance(color.rgb) * 100;
}

/** WCAG 等级徽标文案 */
function levelLabel(level: ContrastLevel): string {
  const map: Record<ContrastLevel, string> = {
    AAA: 'AAA',
    AA: 'AA',
    AA_Large: 'AA L',
    fail: '—',
  };
  return map[level];
}

/** 复制反馈（统一定时清除） */
function flash(key: string) {
  copiedKey.value = key;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedKey.value = ''), 1200);
}

/** 复制单个颜色 */
async function copyHex(hex: string, key: string) {
  try {
    await fasty.clipboard.write(hex);
    flash(key);
  }
  catch (e: unknown) {
    logger.warn('color-compare', '复制颜色失败', e);
  }
}

/** 复制全部颜色 hex */
async function copyAll() {
  const hexes = colors.value.map(c => c.hex).join(' ');
  if (!hexes)
    return;
  try {
    await fasty.clipboard.write(hexes);
    copyAllCopied.value = true;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copyAllCopied.value = false), 1200);
  }
  catch (e: unknown) {
    logger.warn('color-compare', '复制全部颜色失败', e);
  }
}

/** 从输入中移除指定颜色的所有片段 */
function removeColor(hex: string) {
  const next = extractColorTokens(content.value)
    .filter((token) => {
      const parsed = parseColorToken(token);
      return !(parsed && parsed.hex === hex);
    })
    .join(' ');
  content.value = next;
}

/** 清空输入 */
function clear() {
  content.value = '';
  copiedKey.value = '';
}

useKeyboard([
  {
    key: 'Enter',
    meta: true,
    handler: () => {
      void copyAll();
    },
    fireInInput: true,
  },
]);

onMounted(() => {
  if (pluginData.content) {
    content.value = pluginData.content;
  }
  else {
    const initial
      = (typeof route.query.initialContent === 'string' ? route.query.initialContent : '')
        || (typeof route.query.text === 'string' ? route.query.text : '');
    if (initial)
      content.value = initial;
  }
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="color-compare">
    <div class="toolbar">
      <div class="toolbar-left">
        <span v-if="content" class="status-item">
          {{ t('colorCompare.recognized', { count: colors.length }) }}
          <template v-if="invalidCount > 0"> · {{ t('colorCompare.invalid', { count: invalidCount }) }} </template>
        </span>
      </div>
      <div class="toolbar-right">
        <button
          class="tool-btn primary"
          :disabled="colors.length === 0"
          :title="$t('colorCompare.copyAllHint')"
          @click="copyAll"
        >
          <Check v-if="copyAllCopied" :size="14" class="copied" />
          <Copy v-else :size="14" />
          <span class="btn-label">{{ t('colorCompare.copyAll') }}</span>
        </button>
        <button class="tool-btn" :disabled="!content" :title="$t('common.clear')" @click="clear">
          <Trash2 :size="14" />
        </button>
      </div>
    </div>

    <textarea
      v-model="content"
      class="input-area"
      :placeholder="$t('colorCompare.inputPlaceholder')"
      spellcheck="false"
    />

    <div class="scroll-area">
      <div v-if="colors.length === 0" class="empty-state">
        <div class="empty-title">
          {{ t('colorCompare.emptyTitle') }}
        </div>
        <div class="empty-hint">
          {{ t('colorCompare.emptyHint') }}
        </div>
      </div>

      <div v-else class="color-grid">
        <div v-for="color in colors" :key="color.hex" class="color-card">
          <div class="swatch" :style="{ background: color.hex }">
            <button class="remove-btn" :title="$t('common.delete')" @click="removeColor(color.hex)">
              <X :size="12" />
            </button>
            <span v-if="color.alpha < 1" class="alpha-badge">{{ Math.round(color.alpha * 100) }}%</span>
          </div>
          <div class="card-body">
            <div class="card-row hex-row" :title="$t('colorCompare.copyColor')" @click="copyHex(color.hex, color.hex)">
              <span class="hex-value">{{ color.hex }}</span>
              <Check v-if="copiedKey === color.hex" :size="12" class="copied" />
              <Copy v-else :size="12" class="copy-hint" />
            </div>
            <div class="card-row mono">
              {{ toRgbString(color.rgb) }}
            </div>
            <div class="card-row mono">
              {{ toHslString(color.hsl) }}
            </div>
            <div v-if="color.name" class="card-row name-row">
              {{ color.name }}
            </div>
          </div>
        </div>
      </div>

      <div v-if="colors.length >= 2" class="compare-section">
        <div class="section-title">
          {{ t('colorCompare.luminanceOrder') }}
        </div>
        <div class="luminance-list">
          <div v-for="(c, i) in sortedColors" :key="`l-${c.hex}`" class="luminance-row">
            <span class="lumi-index">{{ i + 1 }}</span>
            <div class="lumi-track">
              <div class="lumi-bar" :style="{ width: `${lumiPercent(c)}%`, background: c.hex }" />
            </div>
            <span class="lumi-hex mono">{{ c.hex }}</span>
            <span class="lumi-value mono">{{ lumiPercent(c).toFixed(1) }}%</span>
          </div>
        </div>

        <div v-if="showMatrix" class="matrix-section">
          <div class="section-title">
            {{ t('colorCompare.contrastMatrix') }}
          </div>
          <div class="matrix-wrap">
            <table class="matrix">
              <thead>
                <tr>
                  <th class="corner">
                    {{ t('colorCompare.fgOnBg') }}
                  </th>
                  <th v-for="fg in colors" :key="`h-${fg.hex}`" class="col-head" :style="{ background: fg.hex }">
                    <span class="head-hex mono">{{ fg.hex }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in matrixRows" :key="`r-${row.bg.hex}`">
                  <th class="row-head" :style="{ background: row.bg.hex }">
                    <span class="head-hex mono">{{ row.bg.hex }}</span>
                  </th>
                  <td
                    v-for="cell in row.cells"
                    :key="`c-${cell.fg.hex}`"
                    class="matrix-cell"
                    :class="`level-${cell.level}`"
                    :style="{ background: cell.bg.hex, color: cell.fg.hex }"
                  >
                    <span class="ratio mono">{{ cell.ratio.toFixed(2) }}</span>
                    <span class="level-badge">{{ levelLabel(cell.level) }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="matrix-note">
            {{ t('colorCompare.matrixNote') }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="./ColorCompare.css"></style>
