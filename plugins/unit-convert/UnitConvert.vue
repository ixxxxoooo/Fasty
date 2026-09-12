<!-- @author ixxxxoooo -->
<!-- 单位换算 — 双卡 From/To + 全类结果卡片，参考 TimestampConverter / 业界换算器 -->
<script setup lang="ts">
import { ArrowDownUp, Check, Copy, Star, Target } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

interface UnitInfo {
  id: string
  name_zh: string
  name_en: string
  symbol: string
}
interface UnitCategory {
  id: string
  name_zh: string
  name_en: string
  units: UnitInfo[]
}
interface ConvertItem {
  unit: string
  name_zh: string
  name_en: string
  symbol: string
  value: number
  text: string
}
interface ConvertAllResult {
  items: ConvertItem[]
  updated_at: number | null
  live: boolean
}

const { t, locale } = useI18n();
const isZh = computed(() => locale.value.startsWith('zh'));

/** 插件数据共享（分离窗口 / 启动器携带） */
const pluginData = inject<Record<string, string>>('pluginData', {});

const FAVORITES_KEY = 'unit-convert:favorites';
const HISTORY_KEY = 'unit-convert:last-from';
const COPY_FEEDBACK_MS = 1500;

const categories = ref<UnitCategory[]>([]);
const activeCat = ref('length');
const amount = ref('1');
const fromUnit = ref('');
const toUnit = ref('');
const items = ref<ConvertItem[]>([]);
const meta = ref<{ updated_at: number | null, live: boolean }>({ updated_at: null, live: true });
const copied = ref('');
const favorites = ref<string[]>(readJson(FAVORITES_KEY, []));
const lastFrom = ref<Record<string, string>>(readJson(HISTORY_KEY, {}));
const amountInputRef = ref<HTMLInputElement | null>(null);

let requestSeq = 0;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  }
  catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  }
  catch (e: unknown) {
    logger.debug('unit-convert', '本地存储写入失败', e);
  }
}

const currentCategory = computed(() => categories.value.find(c => c.id === activeCat.value) ?? null);
const unitOptions = computed(() => currentCategory.value?.units ?? []);

/** 单位显示名 */
function unitName(u: { name_zh: string, name_en: string }): string {
  return isZh.value ? u.name_zh : u.name_en;
}

function unitLabel(u: { name_zh: string, name_en: string, symbol: string }): string {
  return u.symbol ? `${unitName(u)} (${u.symbol})` : unitName(u);
}

/** 目标单位主结果 */
const primary = computed(() => items.value.find(i => i.unit === toUnit.value) ?? items.value[0] ?? null);

/** 结果排序：收藏置顶 */
const sortedItems = computed(() => {
  const fav = new Set(favorites.value);
  return [...items.value].sort((a, b) => Number(fav.has(b.unit)) - Number(fav.has(a.unit)));
});

/** 汇率更新时间文案 */
const rateTimeText = computed(() => {
  if (activeCat.value !== 'currency' || !meta.value.updated_at)
    return '';
  const d = new Date(meta.value.updated_at * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${meta.value.live ? t('unitConvert.live') : t('unitConvert.estimated')} · ${hh}:${mm}`;
});

/** 从 pluginData / 初始内容提取数字 */
function applyInitialAmount() {
  const raw = (pluginData.content || '').trim();
  if (!raw)
    return;
  const match = raw.match(/-?\d+(?:[.,]\d+)?/);
  if (match)
    amount.value = match[0].replace(',', '.');
}

/** 加载分类目录 */
async function loadCatalog() {
  try {
    const list = (await fasty.tools.unitCatalog()) as UnitCategory[];
    categories.value = list;
    if (list.length)
      selectCategory(list[0].id);
  }
  catch (e: unknown) {
    logger.warn('unit-convert', '加载单位目录失败', e);
  }
}

/** 切换分类并恢复该分类上次使用的源单位 */
function selectCategory(id: string) {
  activeCat.value = id;
  const units = categories.value.find(c => c.id === id)?.units ?? [];
  if (units.length === 0)
    return;
  const remembered = lastFrom.value[id];
  const from = remembered && units.some(u => u.id === remembered) ? remembered : units[0].id;
  fromUnit.value = from;
  toUnit.value = units.find(u => u.id !== from)?.id ?? from;
  void refresh();
}

/** 执行换算 */
async function refresh(): Promise<void> {
  const value = Number(amount.value);
  if (!Number.isFinite(value) || !fromUnit.value) {
    items.value = [];
    return;
  }
  const seq = ++requestSeq;
  try {
    const res = (await fasty.tools.convertAll(activeCat.value, fromUnit.value, value)) as ConvertAllResult | null;
    if (seq !== requestSeq)
      return;
    items.value = res?.items ?? [];
    meta.value = { updated_at: res?.updated_at ?? null, live: res?.live ?? true };
    if (!res) {
      logger.warn('unit-convert', `换算无结果: ${activeCat.value} ${value} ${fromUnit.value}`);
    }
  }
  catch (e: unknown) {
    logger.warn('unit-convert', '换算失败', e);
    if (seq === requestSeq)
      items.value = [];
  }
}

/** 交换源/目标单位 */
function swapUnits() {
  const prevFrom = fromUnit.value;
  fromUnit.value = toUnit.value;
  toUnit.value = prevFrom;
  void refresh();
}

/** 收藏/取消收藏单位 */
function toggleFavorite(unit: string) {
  const set = new Set(favorites.value);
  if (set.has(unit))
    set.delete(unit);
  else set.add(unit);
  favorites.value = [...set];
  writeJson(FAVORITES_KEY, favorites.value);
}

/** 设为目标单位 */
function setAsTarget(unit: string) {
  toUnit.value = unit;
}

/** 复制结果 */
async function copyText(text: string) {
  if (!text)
    return;
  try {
    await fasty.clipboard.write(text);
    copied.value = text;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copied.value = ''), COPY_FEEDBACK_MS);
  }
  catch (e: unknown) {
    logger.warn('unit-convert', '复制失败', e);
  }
}

watch([amount, fromUnit, toUnit, activeCat], () => {
  if (activeCat.value && fromUnit.value) {
    lastFrom.value = { ...lastFrom.value, [activeCat.value]: fromUnit.value };
    writeJson(HISTORY_KEY, lastFrom.value);
  }
  pluginData.content = amount.value;
  void refresh();
});

onMounted(async () => {
  applyInitialAmount();
  await loadCatalog();
  await nextTick();
  amountInputRef.value?.focus();
  amountInputRef.value?.select();
});

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="unit-convert">
    <!-- 分类 segmented -->
    <div class="tabs">
      <button
        v-for="cat in categories"
        :key="cat.id"
        type="button"
        class="tab"
        :class="{ active: cat.id === activeCat }"
        @click="selectCategory(cat.id)"
      >
        {{ isZh ? cat.name_zh : cat.name_en }}
      </button>
    </div>

    <div class="convert-body">
      <!-- From 卡 -->
      <div class="unit-card from-card">
        <span class="card-label">{{ t('unitConvert.from') }}</span>
        <div class="card-row">
          <input
            ref="amountInputRef"
            v-model="amount"
            class="amount-input"
            type="text"
            inputmode="decimal"
            :placeholder="t('unitConvert.amountPlaceholder')"
          >
          <select v-model="fromUnit" class="unit-select" :aria-label="t('unitConvert.from')">
            <option v-for="u in unitOptions" :key="u.id" :value="u.id">
              {{ unitLabel(u) }}
            </option>
          </select>
        </div>
      </div>

      <!-- 交换 -->
      <div class="swap-row">
        <button class="swap-btn" type="button" :title="t('unitConvert.swap')" @click="swapUnits">
          <ArrowDownUp :size="14" />
        </button>
      </div>

      <!-- To 卡（主结果，可点复制；避免 button 嵌套 select） -->
      <div
        class="unit-card to-card"
        :class="{
          copied: primary && copied === primary.text,
          disabled: !primary,
        }"
        :title="t('unitConvert.copy')"
        role="button"
        tabindex="0"
        @click="primary && copyText(primary.text)"
        @keydown.enter.prevent="primary && copyText(primary.text)"
      >
        <span class="card-label">{{ t('unitConvert.to') }}</span>
        <div class="card-row">
          <span class="to-value">{{ primary?.text || '—' }}</span>
          <select v-model="toUnit" class="unit-select" :aria-label="t('unitConvert.to')" @click.stop>
            <option v-for="u in unitOptions" :key="u.id" :value="u.id">
              {{ unitLabel(u) }}
            </option>
          </select>
          <span class="to-copy-icon">
            <Check v-if="primary && copied === primary.text" :size="14" class="copied-icon" />
            <Copy v-else :size="14" />
          </span>
        </div>
      </div>

      <!-- 全类换算列表 -->
      <div class="list-header">
        <span>{{ t('unitConvert.allUnits') }}</span>
      </div>

      <div class="results">
        <div
          v-for="item in sortedItems"
          :key="item.unit"
          class="result-card"
          :class="{
            favorite: favorites.includes(item.unit),
            active: item.unit === toUnit,
          }"
        >
          <button
            type="button"
            class="star-slot"
            :title="t('unitConvert.favorite')"
            @click.stop="toggleFavorite(item.unit)"
          >
            <Star :size="13" :class="{ filled: favorites.includes(item.unit) }" />
          </button>

          <button type="button" class="result-body" :title="t('unitConvert.copy')" @click="copyText(item.text)">
            <span class="result-name">{{ unitName(item) }}</span>
            <code class="result-value">
              {{ item.text }}
              <em v-if="item.symbol">{{ item.symbol }}</em>
            </code>
            <Check v-if="copied === item.text" :size="13" class="copied-icon" />
            <Copy v-else :size="13" class="copy-icon" />
          </button>

          <button
            type="button"
            class="target-btn"
            :title="t('unitConvert.setAsTarget')"
            @click.stop="setAsTarget(item.unit)"
          >
            <Target :size="13" />
          </button>
        </div>

        <p v-if="sortedItems.length === 0" class="empty">
          {{ t('unitConvert.noMatch') }}
        </p>
      </div>
    </div>

    <!-- 底栏状态 -->
    <div class="footer-bar">
      <span v-if="rateTimeText" class="footer-meta">{{ rateTimeText }}</span>
      <span class="footer-hint">{{ t('unitConvert.copyHint') }}</span>
    </div>
  </div>
</template>

<style scoped>
.unit-convert {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-bg-primary);
  user-select: none;
}

.tabs {
  display: flex;
  gap: 2px;
  overflow-x: auto;
  flex-shrink: 0;
  padding: var(--space-4) var(--space-6) 0;
}

.tab {
  flex-shrink: 0;
  padding: 4px 10px;
  height: 26px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--duration-fast);
}

.tab:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}

.tab.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}

.convert-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: var(--space-4) var(--space-6);
  gap: var(--space-3);
  overflow: hidden;
}

.unit-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-5);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  text-align: left;
  width: 100%;
}

.from-card {
  border-color: var(--color-accent);
  border-width: 2px;
}

.to-card {
  cursor: pointer;
  transition:
    background var(--duration-fast),
    border-color var(--duration-fast);
}

.to-card:hover:not(.disabled) {
  background: var(--color-bg-tertiary);
}

.to-card.copied {
  border-color: var(--color-success);
}

.to-card.disabled {
  cursor: default;
  opacity: 0.7;
}

.card-label {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-weight: 500;
}

.card-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.amount-input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  font-family: var(--font-mono);
  font-weight: 600;
  outline: none;
  user-select: text;
}

.amount-input::placeholder {
  font-weight: 400;
  color: var(--color-text-tertiary);
  font-size: var(--text-md);
}

.to-value {
  flex: 1;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--color-text-primary);
  user-select: text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.unit-select {
  max-width: 42%;
  min-width: 96px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  outline: none;
  cursor: pointer;
  flex-shrink: 0;
}

.unit-select:focus {
  border-color: var(--color-accent);
}

.to-copy-icon {
  display: flex;
  align-items: center;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.swap-row {
  display: flex;
  justify-content: center;
  flex-shrink: 0;
  margin: calc(var(--space-1) * -1) 0;
}

.swap-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border-light);
  border-radius: 999px;
  background: var(--color-bg-primary);
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.swap-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.list-header {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-weight: 500;
  padding-top: var(--space-2);
  flex-shrink: 0;
}

.results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: var(--space-2);
}

.result-card {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-light);
  border-left: 3px solid transparent;
  transition: background var(--duration-fast);
}

.result-card:hover {
  background: var(--color-bg-tertiary);
}

.result-card.active {
  border-left-color: var(--color-accent);
}

.result-body {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
  color: inherit;
}

.result-name {
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  white-space: nowrap;
  flex-shrink: 0;
  min-width: 56px;
}

.result-value {
  flex: 1;
  text-align: right;
  font-family: var(--font-mono);
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  user-select: text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-value em {
  font-style: normal;
  font-weight: 400;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  margin-left: var(--space-1);
}

.star-slot,
.target-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0;
  transition:
    opacity var(--duration-fast),
    color var(--duration-fast),
    background var(--duration-fast);
}

.result-card:hover .star-slot,
.result-card:hover .target-btn,
.result-card.favorite .star-slot,
.result-card .copy-icon,
.result-body:hover .copy-icon {
  opacity: 1;
}

.result-card.favorite .star-slot {
  opacity: 1;
}

.star-slot:hover,
.target-btn:hover {
  background: var(--color-bg-primary);
  color: var(--color-accent);
}

.star-slot .filled {
  color: var(--color-warning);
  fill: var(--color-warning);
}

.copy-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
  opacity: 0;
}

.copied-icon {
  color: var(--color-success);
  flex-shrink: 0;
  opacity: 1;
}

.empty {
  padding: var(--space-10);
  text-align: center;
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}

.footer-bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-6);
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}

.footer-meta {
  font-size: var(--text-xs);
  color: var(--color-accent);
  font-family: var(--font-mono);
}

.footer-hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  margin-left: auto;
}
</style>
