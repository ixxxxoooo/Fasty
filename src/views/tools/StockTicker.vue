<!-- @author ygw -->
<!-- 股票盯盘插件 — 管理模式（主窗口）+ 迷你模式（分离小窗） -->
<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, inject, watch, nextTick } from 'vue';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { invoke } from '@tauri-apps/api/core';
import {
  Plus, Trash2, Search, RefreshCw, Loader2, Settings2,
  TrendingUp, TrendingDown, Minus, Eye, EyeOff, GripVertical,
} from 'lucide-vue-next';
import { logger } from '@/utils/logger';

// ─────────────────────── 类型定义 ───────────────────────

/** 自选股配置 */
interface StockItem {
  /** 股票代码（如 600519） */
  code: string;
  /** 市场标识: 1=沪, 0=深/创 */
  market: number;
  /** 股票名称 */
  name: string;
}

/** 股票实时行情 */
interface StockQuote {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  preClose: number;
  volume: string;
  /** 是否已获取到数据 */
  loaded: boolean;
}

/** 搜索建议项 */
interface SuggestItem {
  code: string;
  name: string;
  market: number;
  type: string;
}

// ─────────────────────── 数据 ───────────────────────

const pluginData = inject<Record<string, any>>('pluginData', {});

/** 是否为独立小窗模式 */
const isStandalone = ref(false);

/** 自选股列表 */
const stocks = ref<StockItem[]>([]);

/** 实时行情 */
const quotes = reactive<Record<string, StockQuote>>({});

/** 搜索相关 */
const searchQuery = ref('');
const searchResults = ref<SuggestItem[]>([]);
const isSearching = ref(false);

/** 设置 */
const refreshInterval = ref(5); // 秒
const opacity = ref(90); // 百分比 0-100
const showSettings = ref(false);

/** 刷新状态 */
const isRefreshing = ref(false);
const lastRefreshTime = ref('');
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

// ─────────────────────── 计算属性 ───────────────────────

/** 是否为交易时段（粗略判断） */
const isTradingHours = computed(() => {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  const day = now.getDay();
  if (day === 0 || day === 6) return false;
  const t = h * 60 + m;
  return (t >= 555 && t <= 690) || (t >= 780 && t <= 900); // 9:15-11:30, 13:00-15:00
});

/** 当前实际刷新间隔（非交易时段放宽到 60s） */
const actualInterval = computed(() => isTradingHours.value ? refreshInterval.value : 60);

/** 小窗透明度 CSS */
const opacityStyle = computed(() => isStandalone.value
  ? { opacity: opacity.value / 100 }
  : {},
);

// ─────────────────────── 数据持久化 ───────────────────────

/** 从 pluginData 恢复数据 */
function restoreFromPluginData() {
  if (pluginData.stocks && Array.isArray(pluginData.stocks)) {
    stocks.value = pluginData.stocks;
  }
  if (typeof pluginData.refreshInterval === 'number') {
    refreshInterval.value = pluginData.refreshInterval;
  }
  if (typeof pluginData.opacity === 'number') {
    opacity.value = pluginData.opacity;
  }
}

/** 保存数据到 pluginData（自动持久化） */
function syncToPluginData() {
  pluginData.stocks = stocks.value;
  pluginData.refreshInterval = refreshInterval.value;
  pluginData.opacity = opacity.value;
}

watch([stocks, refreshInterval, opacity], syncToPluginData, { deep: true });

// ─────────────────────── 股票数据获取 ───────────────────────

/**
 * 批量获取实时行情（东方财富 API）
 *
 * API: push2.eastmoney.com/api/qt/ulist.np/get
 * 字段: f2=现价, f3=涨跌幅%, f4=涨跌额, f5=成交量, f6=成交额,
 *       f12=代码, f14=名称, f15=最高, f16=最低, f17=今开, f18=昨收
 */
async function fetchQuotes() {
  if (stocks.value.length === 0) return;
  isRefreshing.value = true;
  try {
    const secids = stocks.value.map(s => `${s.market}.${s.code}`).join(',');
    const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f5,f12,f14,f15,f16,f17,f18&secids=${secids}`;
    const resp = await invoke<{ status: number; body: string }>('http_request', {
      options: { url, method: 'GET', timeout: 10000 },
    });

    if (resp.status === 200) {
      const data = JSON.parse(resp.body);
      if (data?.data?.diff) {
        for (const item of data.data.diff) {
          const code = String(item.f12);
          quotes[code] = {
            code,
            name: item.f14 ?? '--',
            price: item.f2 ?? 0,
            change: item.f4 ?? 0,
            changePercent: item.f3 ?? 0,
            open: item.f17 ?? 0,
            high: item.f15 ?? 0,
            low: item.f16 ?? 0,
            preClose: item.f18 ?? 0,
            volume: formatVolume(item.f5),
            loaded: true,
          };
        }
      }
    }
    lastRefreshTime.value = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  } catch (e) {
    logger.error('stock-ticker', '获取行情失败', e);
  } finally {
    isRefreshing.value = false;
  }
}

/** 格式化成交量 */
function formatVolume(vol: number | null): string {
  if (!vol) return '--';
  if (vol >= 10000_0000) return (vol / 10000_0000).toFixed(2) + '亿';
  if (vol >= 10000) return (vol / 10000).toFixed(1) + '万';
  return String(vol);
}

/** 搜索股票（东方财富搜索 API） */
async function searchStock() {
  const q = searchQuery.value.trim();
  if (!q) { searchResults.value = []; return; }
  isSearching.value = true;
  try {
    const url = `https://searchapi.eastmoney.com/api/suggest/get?input=${encodeURIComponent(q)}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=8`;
    const resp = await invoke<{ status: number; body: string }>('http_request', {
      options: { url, method: 'GET', timeout: 8000 },
    });
    if (resp.status === 200) {
      const data = JSON.parse(resp.body);
      const list: SuggestItem[] = [];
      if (data?.QuotationCodeTable?.Data) {
        for (const item of data.QuotationCodeTable.Data) {
          // 只要 A 股（沪深主板、创业板、科创板）
          if (item.MktNum === '1' || item.MktNum === '0') {
            list.push({
              code: item.Code,
              name: item.Name,
              market: Number(item.MktNum),
              type: item.SecurityTypeName ?? '股票',
            });
          }
        }
      }
      searchResults.value = list;
    }
  } catch (e) {
    logger.error('stock-ticker', '搜索股票失败', e);
  } finally {
    isSearching.value = false;
  }
}

/** 防抖搜索 */
function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(searchStock, 300);
}

// ─────────────────────── 自选股管理 ───────────────────────

/** 添加自选股 */
function addStock(item: SuggestItem) {
  if (stocks.value.some(s => s.code === item.code && s.market === item.market)) return;
  stocks.value.push({ code: item.code, market: item.market, name: item.name });
  searchQuery.value = '';
  searchResults.value = [];
  void fetchQuotes();
}

/** 删除自选股 */
function removeStock(idx: number) {
  const removed = stocks.value.splice(idx, 1);
  if (removed.length > 0) delete quotes[removed[0].code];
}

// ─────────────────────── 刷新控制 ───────────────────────

function startAutoRefresh() {
  stopAutoRefresh();
  void fetchQuotes();
  refreshTimer = setInterval(() => void fetchQuotes(), actualInterval.value * 1000);
}

function stopAutoRefresh() {
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
}

/** 刷新间隔或交易时段变化时重启定时器 */
watch(actualInterval, () => {
  if (stocks.value.length > 0) startAutoRefresh();
});

// ─────────────────────── 格式化工具 ───────────────────────

/** 涨跌颜色 */
function changeColor(pct: number): string {
  if (pct > 0) return '#ee3b3b'; // 红涨
  if (pct < 0) return '#00b578'; // 绿跌
  return 'var(--color-text-secondary)'; // 平
}

/** 涨跌幅文本 */
function formatChange(pct: number): string {
  if (pct > 0) return `+${pct.toFixed(2)}%`;
  return `${pct.toFixed(2)}%`;
}

/** 价格文本 */
function formatPrice(p: number): string {
  return p.toFixed(2);
}

// ─────────────────────── 生命周期 ───────────────────────

onMounted(async () => {
  // 判断是否为独立窗口
  try {
    const win = getCurrentWebviewWindow();
    isStandalone.value = win.label !== 'launcher';
  } catch {
    isStandalone.value = false;
  }

  restoreFromPluginData();

  if (stocks.value.length > 0) {
    startAutoRefresh();
  }
});

onUnmounted(() => {
  stopAutoRefresh();
  if (searchTimer) clearTimeout(searchTimer);
});
</script>

<template>
  <!-- ============ 迷你模式（分离小窗） ============ -->
  <div v-if="isStandalone" class="mini-root" :style="opacityStyle">
    <!-- 迷你标题栏 -->
    <div class="mini-header" data-tauri-drag-region>
      <span class="mini-title" data-tauri-drag-region>股票盯盘</span>
      <span v-if="lastRefreshTime" class="mini-time" data-tauri-drag-region>{{ lastRefreshTime }}</span>
      <button class="mini-btn" title="刷新" @click="fetchQuotes">
        <RefreshCw :size="10" :class="{ spin: isRefreshing }" />
      </button>
    </div>

    <!-- 股票列表 -->
    <div class="mini-list">
      <div
        v-for="stock in stocks"
        :key="stock.code"
        class="mini-item"
      >
        <span class="mini-name">{{ stock.name }}</span>
        <template v-if="quotes[stock.code]?.loaded">
          <span class="mini-price" :style="{ color: changeColor(quotes[stock.code].changePercent) }">
            {{ formatPrice(quotes[stock.code].price) }}
          </span>
          <span class="mini-change" :style="{ color: changeColor(quotes[stock.code].changePercent) }">
            {{ formatChange(quotes[stock.code].changePercent) }}
          </span>
        </template>
        <template v-else>
          <span class="mini-price" style="color:var(--color-text-tertiary)">--</span>
          <span class="mini-change" style="color:var(--color-text-tertiary)">--%</span>
        </template>
      </div>

      <div v-if="stocks.length === 0" class="mini-empty">
        暂无自选股
      </div>
    </div>

    <!-- 底部状态 -->
    <div class="mini-footer" data-tauri-drag-region>
      <span v-if="!isTradingHours" class="mini-status closed">已收盘</span>
      <span v-else class="mini-status trading">交易中</span>
    </div>
  </div>

  <!-- ============ 管理模式（主窗口） ============ -->
  <div v-else class="manage-root">
    <!-- 搜索添加 -->
    <div class="search-section">
      <div class="search-bar">
        <Search :size="14" class="search-icon" />
        <input
          v-model="searchQuery"
          class="search-input"
          placeholder="搜索股票代码或名称..."
          @input="onSearchInput"
        />
        <Loader2 v-if="isSearching" :size="14" class="spin" />
      </div>

      <!-- 搜索结果 -->
      <div v-if="searchResults.length > 0" class="search-results">
        <div
          v-for="item in searchResults"
          :key="`${item.market}.${item.code}`"
          class="search-item"
          @click="addStock(item)"
        >
          <div class="search-item-left">
            <span class="search-code">{{ item.code }}</span>
            <span class="search-name">{{ item.name }}</span>
          </div>
          <span class="search-market">{{ item.market === 1 ? '沪' : '深' }}</span>
          <Plus :size="14" class="add-icon" />
        </div>
      </div>
    </div>

    <!-- 自选股列表 -->
    <div class="stock-list">
      <div class="list-header">
        <span class="lh-title">自选股</span>
        <span class="lh-count">{{ stocks.length }} 只</span>
        <button class="lh-btn" title="刷新行情" @click="fetchQuotes">
          <RefreshCw :size="13" :class="{ spin: isRefreshing }" />
        </button>
        <button class="lh-btn" title="设置" @click="showSettings = !showSettings">
          <Settings2 :size="13" />
        </button>
      </div>

      <!-- 设置面板 -->
      <div v-if="showSettings" class="settings-panel">
        <div class="setting-row">
          <span class="setting-label">刷新间隔（秒）</span>
          <input
            v-model.number="refreshInterval"
            type="number"
            min="3"
            max="60"
            class="setting-input"
          />
        </div>
        <div class="setting-row">
          <span class="setting-label">小窗透明度</span>
          <input
            v-model.number="opacity"
            type="range"
            min="30"
            max="100"
            class="setting-slider"
          />
          <span class="setting-val">{{ opacity }}%</span>
        </div>
        <div class="setting-hint">
          提示：按 ⌘D 分离为迷你悬浮窗
        </div>
      </div>

      <!-- 表头 -->
      <div v-if="stocks.length > 0" class="table-header">
        <span class="th-name">名称</span>
        <span class="th-price">现价</span>
        <span class="th-change">涨跌幅</span>
        <span class="th-op"></span>
      </div>

      <!-- 数据行 -->
      <div
        v-for="(stock, idx) in stocks"
        :key="stock.code"
        class="stock-row"
      >
        <div class="sr-name">
          <span class="sr-stockname">{{ stock.name }}</span>
          <span class="sr-code">{{ stock.code }}</span>
        </div>
        <span
          class="sr-price"
          :style="{ color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '' }"
        >
          {{ quotes[stock.code]?.loaded ? formatPrice(quotes[stock.code].price) : '--' }}
        </span>
        <span
          class="sr-change"
          :style="{
            color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '',
            background: quotes[stock.code]?.loaded
              ? (quotes[stock.code].changePercent > 0 ? 'rgba(238,59,59,0.1)' : quotes[stock.code].changePercent < 0 ? 'rgba(0,181,120,0.1)' : '')
              : ''
          }"
        >
          {{ quotes[stock.code]?.loaded ? formatChange(quotes[stock.code].changePercent) : '--%' }}
        </span>
        <button class="sr-del" title="删除" @click="removeStock(idx)">
          <Trash2 :size="12" />
        </button>
      </div>

      <div v-if="stocks.length === 0" class="empty-state">
        <TrendingUp :size="32" style="color:var(--color-text-tertiary)" />
        <p>搜索并添加你关注的股票</p>
        <p class="empty-hint">分离后将变为迷你悬浮窗</p>
      </div>
    </div>

    <!-- 底部状态 -->
    <div class="manage-footer">
      <span v-if="!isTradingHours" class="status closed">已收盘</span>
      <span v-else class="status trading">交易中</span>
      <span v-if="lastRefreshTime" class="last-refresh">最后更新 {{ lastRefreshTime }}</span>
      <span class="interval-hint">{{ isTradingHours ? refreshInterval : 60 }}s 刷新</span>
    </div>
  </div>
</template>

<style scoped>
/* ─────────────── 迷你模式 ─────────────── */
.mini-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  font-size: 11px;
  user-select: none;
  -webkit-user-select: none;
}

.mini-header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  font-size: 10px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
  cursor: grab;
}
.mini-title { font-weight: 600; }
.mini-time { margin-left: auto; font-size: 9px; }
.mini-btn {
  width: 16px; height: 16px;
  border: none; background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  border-radius: 3px;
  -webkit-app-region: no-drag;
}
.mini-btn:hover { background: var(--color-bg-secondary); color: var(--color-text-primary); }

.mini-list {
  flex: 1;
  overflow-y: auto;
  padding: 0 6px;
}

.mini-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px;
  border-radius: 4px;
  line-height: 1.4;
}
.mini-item:hover { background: var(--color-bg-secondary); }
.mini-name {
  flex: 1;
  font-size: 11px;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.mini-price {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  min-width: 50px;
  text-align: right;
}
.mini-change {
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  min-width: 52px;
  text-align: right;
  padding: 1px 4px;
  border-radius: 3px;
}

.mini-empty {
  text-align: center;
  color: var(--color-text-tertiary);
  padding: 12px 0;
  font-size: 10px;
}

.mini-footer {
  display: flex;
  align-items: center;
  padding: 2px 8px 3px;
  font-size: 9px;
  flex-shrink: 0;
  cursor: grab;
}
.mini-status {
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 9px;
  font-weight: 500;
}
.mini-status.trading { color: #ee3b3b; background: rgba(238,59,59,0.1); }
.mini-status.closed { color: var(--color-text-tertiary); background: var(--color-bg-secondary); }

/* ─────────────── 管理模式 ─────────────── */
.manage-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 8px;
  padding: 12px;
  overflow: hidden;
}

/* 搜索 */
.search-section { position: relative; flex-shrink: 0; }
.search-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.search-icon { color: var(--color-text-tertiary); flex-shrink: 0; }
.search-input {
  flex: 1;
  border: none; outline: none; background: transparent;
  font-size: 13px;
  color: var(--color-text-primary);
}
.search-results {
  position: absolute;
  top: 100%;
  left: 0; right: 0;
  margin-top: 4px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: 0 4px 12px rgba(0,0,0,0.15);
  max-height: 240px;
  overflow-y: auto;
  z-index: 100;
}
.search-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  cursor: pointer;
}
.search-item:hover { background: var(--color-bg-secondary); }
.search-item-left { flex: 1; display: flex; gap: 8px; align-items: baseline; }
.search-code { font-size: 13px; font-weight: 600; color: var(--color-text-primary); font-variant-numeric: tabular-nums; }
.search-name { font-size: 12px; color: var(--color-text-secondary); }
.search-market { font-size: 10px; padding: 1px 5px; background: var(--color-bg-secondary); border-radius: 3px; color: var(--color-text-tertiary); }
.add-icon { color: var(--color-accent); flex-shrink: 0; }

/* 列表 */
.stock-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; }
.list-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.lh-title { font-size: 13px; font-weight: 600; color: var(--color-text-primary); }
.lh-count { font-size: 11px; color: var(--color-text-tertiary); margin-right: auto; }
.lh-btn {
  width: 26px; height: 26px;
  border: 1px solid var(--color-border); background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
}
.lh-btn:hover { background: var(--color-bg-secondary); }

/* 设置面板 */
.settings-panel {
  padding: 10px 12px;
  margin: 8px 0;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}
.setting-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.setting-label { font-size: 12px; color: var(--color-text-secondary); min-width: 100px; }
.setting-input {
  width: 60px;
  padding: 3px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  text-align: center;
}
.setting-slider { flex: 1; accent-color: var(--color-accent); }
.setting-val { font-size: 11px; color: var(--color-text-tertiary); min-width: 32px; text-align: right; }
.setting-hint {
  font-size: 11px;
  color: var(--color-text-tertiary);
  padding: 4px 0 0;
  border-top: 1px solid var(--color-border-light);
}

/* 表头 */
.table-header {
  display: flex;
  align-items: center;
  padding: 6px 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.th-name { flex: 1; }
.th-price { width: 70px; text-align: right; }
.th-change { width: 72px; text-align: right; }
.th-op { width: 28px; }

/* 数据行 */
.stock-row {
  display: flex;
  align-items: center;
  padding: 8px 4px;
  border-bottom: 1px solid var(--color-border-light);
}
.stock-row:last-child { border-bottom: none; }
.stock-row:hover { background: var(--color-bg-secondary); border-radius: var(--radius-sm); }
.sr-name { flex: 1; display: flex; flex-direction: column; gap: 1px; }
.sr-stockname { font-size: 13px; font-weight: 500; color: var(--color-text-primary); }
.sr-code { font-size: 10px; color: var(--color-text-tertiary); font-variant-numeric: tabular-nums; }
.sr-price {
  width: 70px;
  text-align: right;
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.sr-change {
  width: 64px;
  text-align: center;
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  padding: 2px 6px;
  border-radius: 4px;
  margin-left: 8px;
}
.sr-del {
  width: 24px; height: 24px;
  border: none; background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  border-radius: var(--radius-sm);
  opacity: 0;
  margin-left: 4px;
}
.stock-row:hover .sr-del { opacity: 1; }
.sr-del:hover { background: rgba(238,59,59,0.1); color: #ee3b3b; }

/* 空状态 */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-text-tertiary);
  font-size: 13px;
}
.empty-hint { font-size: 11px; color: var(--color-text-quaternary); }

/* 底部 */
.manage-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.status {
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
}
.status.trading { color: #ee3b3b; background: rgba(238,59,59,0.08); }
.status.closed { color: var(--color-text-tertiary); background: var(--color-bg-secondary); }
.last-refresh { font-size: 11px; color: var(--color-text-tertiary); }
.interval-hint { font-size: 10px; color: var(--color-text-quaternary); margin-left: auto; }

/* 通用 */
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
