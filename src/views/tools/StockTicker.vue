<!-- @author ygw -->
<!-- 股票盯盘插件 — 管理模式（主窗口）+ 迷你模式（分离小窗） -->
<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, inject, watch } from 'vue';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { fasty } from '@/services/fasty-api';
import { emit } from '@tauri-apps/api/event';
import {
  Plus, Trash2, Search, RefreshCw, Loader2, Settings2,
  TrendingUp, Maximize2,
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
  /** 是否为内置指数（默认不可删除，但用户可选择删除） */
  builtin?: boolean;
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

// ─────────────────────── 常量 ───────────────────────

/**
 * 默认内置指数 — 首次使用时自动添加
 * 包含 A 股四大核心指数
 */
const DEFAULT_INDICES: StockItem[] = [
  { code: '000001', market: 1, name: '上证指数', builtin: true },
  { code: '399001', market: 0, name: '深证成指', builtin: true },
  { code: '399006', market: 0, name: '创业板指', builtin: true },
  { code: '000688', market: 1, name: '科创50', builtin: true },
];

// ─────────────────────── 数据 ───────────────────────

const pluginData = inject<Record<string, any>>('pluginData', {});
const headerExtraRef = inject<import('vue').Ref<HTMLElement | null>>('headerExtraRef');
const headerExtraEl = computed(() => headerExtraRef?.value ?? null);
const isMounted = ref(false);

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
/** 距下次刷新的倒计时（秒） */
const countdown = ref(0);
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let countdownTimer: ReturnType<typeof setInterval> | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

/** 是否已完成首次数据初始化（防止 pluginData 为空时覆盖默认值） */
const initialized = ref(false);

// ─────────────────────── 计算属性 ───────────────────────

/** 是否为交易时段（粗略判断，含集合竞价） */
const isTradingHours = computed(() => {
  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  // 9:15-11:30 集合竞价+上午盘, 13:00-15:00 下午盘
  return (t >= 555 && t <= 690) || (t >= 780 && t <= 900);
});

/**
 * 当前实际刷新间隔（秒）
 * - 交易时段：用户配置值（默认 5s）
 * - 非交易时段：60s（节省流量和 API 调用）
 */
const actualInterval = computed(() => isTradingHours.value ? refreshInterval.value : 60);

/** 小窗透明度 CSS */
const opacityStyle = computed(() => isStandalone.value
  ? { opacity: opacity.value / 100 }
  : {},
);

/** 刷新状态文案 */
const refreshStatusText = computed(() => {
  if (isRefreshing.value) return '刷新中...';
  if (countdown.value > 0) return `${countdown.value}s 后刷新`;
  return `每 ${actualInterval.value}s 刷新`;
});

// ─────────────────────── 数据持久化 ───────────────────────

/**
 * 从 pluginData 恢复数据
 * 首次使用（无持久化数据）时填充默认指数
 */
function restoreFromPluginData() {
  if (pluginData.stocks && Array.isArray(pluginData.stocks) && pluginData.stocks.length > 0) {
    stocks.value = pluginData.stocks;
  } else {
    // 首次使用：填充默认四大指数
    stocks.value = [...DEFAULT_INDICES];
  }
  if (typeof pluginData.refreshInterval === 'number') {
    refreshInterval.value = pluginData.refreshInterval;
  }
  if (typeof pluginData.opacity === 'number') {
    opacity.value = pluginData.opacity;
  }
  initialized.value = true;
}

/** 保存数据到 pluginData（自动持久化） */
function syncToPluginData() {
  if (!initialized.value) return;
  pluginData.stocks = stocks.value;
  pluginData.refreshInterval = refreshInterval.value;
  pluginData.opacity = opacity.value;
}

watch([stocks, refreshInterval, opacity], syncToPluginData, { deep: true });

// ─────────────────────── 股票数据获取 ───────────────────────

/**
 * 批量获取实时行情（东方财富 push2 API）
 *
 * 接口: https://push2.eastmoney.com/api/qt/ulist.np/get
 * 参数:
 *   fltt=2     — 数据已除以 100（直接可用）
 *   fields     — 请求字段
 *   secids     — 证券 ID 列表（market.code）
 *
 * 字段说明:
 *   f2=现价, f3=涨跌幅%, f4=涨跌额, f5=成交量(手),
 *   f12=代码, f14=名称, f15=最高, f16=最低, f17=今开, f18=昨收
 */
async function fetchQuotes() {
  if (stocks.value.length === 0) return;
  isRefreshing.value = true;
  try {
    const secids = stocks.value.map(s => `${s.market}.${s.code}`).join(',');
    const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f5,f12,f14,f15,f16,f17,f18&secids=${secids}`;
    const resp = await fasty.httpRequest({ url, method: 'GET', timeout: 10000 });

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
    const resp = await fasty.httpRequest({ url, method: 'GET', timeout: 8000 });
    if (resp.status === 200) {
      const data = JSON.parse(resp.body);
      const list: SuggestItem[] = [];
      if (data?.QuotationCodeTable?.Data) {
        for (const item of data.QuotationCodeTable.Data) {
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

/** 检查股票是否已在自选列表中 */
function isStockAdded(code: string, market: number): boolean {
  return stocks.value.some(s => s.code === code && s.market === market);
}

// ─────────────────────── 刷新控制 ───────────────────────

/**
 * 启动自动刷新
 * 同时启动倒计时显示，让用户清楚知道刷新节奏
 */
function startAutoRefresh() {
  stopAutoRefresh();
  void fetchQuotes();
  countdown.value = actualInterval.value;

  // 主刷新定时器
  refreshTimer = setInterval(() => {
    void fetchQuotes();
    countdown.value = actualInterval.value;
  }, actualInterval.value * 1000);

  // 倒计时显示定时器（每秒 -1）
  countdownTimer = setInterval(() => {
    if (countdown.value > 0) countdown.value--;
  }, 1000);
}

function stopAutoRefresh() {
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  countdown.value = 0;
}

/** 刷新间隔或交易时段变化时重启定时器 */
watch(actualInterval, () => {
  if (stocks.value.length > 0) startAutoRefresh();
});

// ─────────────────────── 返回主窗口 ───────────────────────

/**
 * 从迷你小窗返回主窗口的插件页面
 * 1. 通知主窗口显示并跳转到 stock-ticker 插件
 * 2. 关闭当前分离窗口
 */
async function returnToMainWindow() {
  try {
    // 通过 navigate 事件通知主窗口跳转到本插件
    await emit('navigate', 'plugin:stock-ticker');
    // 显示主窗口
    await fasty.showMainWindow();
    // 关闭当前小窗
    const win = getCurrentWebviewWindow();
    await win.close();
  } catch (e) {
    logger.error('stock-ticker', '返回主窗口失败', e);
  }
}

// ─────────────────────── 格式化工具 ───────────────────────

/** 涨跌颜色（A 股：红涨绿跌） */
function changeColor(pct: number): string {
  if (pct > 0) return '#ee3b3b';
  if (pct < 0) return '#00b578';
  return 'var(--color-text-secondary)';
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
  isMounted.value = true;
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
    <!-- 迷你标题栏扩展：倒计时 + 手动刷新 + 返回主界面（注入全局统一标题栏） -->
    <Teleport v-if="isMounted" to="#plugin-header-extra">
      <div class="mini-header-extra" data-tauri-drag-region>
        <span class="mini-refresh-hint" data-tauri-drag-region>{{ refreshStatusText }}</span>
        <button class="mini-header-btn" title="手动刷新" @click="fetchQuotes">
          <RefreshCw :size="11" :class="{ spin: isRefreshing }" />
        </button>
        <button class="mini-header-btn" title="返回完整界面" @click="returnToMainWindow">
          <Maximize2 :size="11" />
        </button>
      </div>
    </Teleport>

    <!-- 股票列表 -->
    <div class="mini-list">
      <div
        v-for="stock in stocks"
        :key="`${stock.market}.${stock.code}`"
        class="mini-item"
      >
        <span class="mini-name">{{ quotes[stock.code]?.name ?? stock.name }}</span>
        <template v-if="quotes[stock.code]?.loaded">
          <span class="mini-price" :style="{ color: changeColor(quotes[stock.code].changePercent) }">
            {{ formatPrice(quotes[stock.code].price) }}
          </span>
          <span
            class="mini-change"
            :style="{
              color: changeColor(quotes[stock.code].changePercent),
              background: quotes[stock.code].changePercent > 0
                ? 'rgba(238,59,59,0.12)'
                : quotes[stock.code].changePercent < 0
                  ? 'rgba(0,181,120,0.12)'
                  : 'var(--color-bg-secondary)'
            }"
          >
            {{ formatChange(quotes[stock.code].changePercent) }}
          </span>
        </template>
        <template v-else>
          <span class="mini-price loading-placeholder">--</span>
          <span class="mini-change loading-placeholder">--%</span>
        </template>
      </div>

      <div v-if="stocks.length === 0" class="mini-empty">暂无自选股</div>
    </div>

    <!-- 底部状态 -->
    <div class="mini-footer" data-tauri-drag-region>
      <span v-if="!isTradingHours" class="mini-status closed">已收盘</span>
      <span v-else class="mini-status trading">交易中</span>
      <span v-if="lastRefreshTime" class="mini-update-time" data-tauri-drag-region>{{ lastRefreshTime }}</span>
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
          :class="{ 'is-added': isStockAdded(item.code, item.market) }"
          @click="addStock(item)"
        >
          <div class="search-item-left">
            <span class="search-code">{{ item.code }}</span>
            <span class="search-name">{{ item.name }}</span>
          </div>
          <span class="search-type">{{ item.type }}</span>
          <span class="search-market">{{ item.market === 1 ? '沪' : '深' }}</span>
          <span v-if="isStockAdded(item.code, item.market)" class="added-label">已添加</span>
          <Plus v-else :size="14" class="add-icon" />
        </div>
      </div>
    </div>

    <!-- 自选股列表 -->
    <div class="stock-list">
      <div class="list-header">
        <span class="lh-title">自选股</span>
        <span class="lh-count">{{ stocks.length }} 只</span>
        <span class="lh-refresh-status">{{ refreshStatusText }}</span>
        <button class="lh-btn" title="手动刷新" @click="fetchQuotes">
          <RefreshCw :size="13" :class="{ spin: isRefreshing }" />
        </button>
        <button class="lh-btn" :class="{ active: showSettings }" title="设置" @click="showSettings = !showSettings">
          <Settings2 :size="13" />
        </button>
      </div>

      <!-- 设置面板 -->
      <div v-if="showSettings" class="settings-panel">
        <div class="setting-row">
          <span class="setting-label">刷新间隔</span>
          <input
            v-model.number="refreshInterval"
            type="number"
            min="3"
            max="60"
            class="setting-input"
          />
          <span class="setting-unit">秒</span>
          <span class="setting-note">（非交易时段自动降为 60s）</span>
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
          💡 按 ⌘D 分离为迷你悬浮窗，自动置顶 + 自动刷新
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
        :key="`${stock.market}.${stock.code}`"
        class="stock-row"
      >
        <div class="sr-name">
          <div class="sr-name-row">
            <span class="sr-stockname">{{ quotes[stock.code]?.name ?? stock.name }}</span>
            <span v-if="stock.builtin" class="sr-tag">指数</span>
          </div>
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

    <!-- 底部状态栏 -->
    <div class="manage-footer">
      <span v-if="!isTradingHours" class="status closed">已收盘</span>
      <span v-else class="status trading">交易中</span>
      <span v-if="lastRefreshTime" class="last-refresh">{{ lastRefreshTime }} 更新</span>
      <span class="interval-hint">
        {{ isTradingHours ? `${refreshInterval}s` : '60s' }} 自动刷新
      </span>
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

.mini-header-extra {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  min-width: 0;
  height: 100%;
}

.mini-refresh-hint {
  font-size: 9px;
  color: var(--color-text-quaternary, var(--color-text-tertiary));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  user-select: none;
  cursor: grab;
  margin-right: 2px;
}

.mini-header-btn {
  width: 20px;
  height: 20px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  -webkit-app-region: no-drag;
  flex-shrink: 0;
  transition: all 0.1s ease;
}

.mini-header-btn:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}

.mini-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 6px;
}

.mini-item {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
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
  min-width: 52px;
  text-align: right;
}
.mini-change {
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  min-width: 56px;
  text-align: center;
  padding: 1px 4px;
  border-radius: 3px;
}
.loading-placeholder { color: var(--color-text-tertiary) !important; }

.mini-empty {
  text-align: center;
  color: var(--color-text-tertiary);
  padding: 12px 0;
  font-size: 10px;
}

.mini-footer {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px 4px;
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
.mini-update-time {
  margin-left: auto;
  font-size: 9px;
  color: var(--color-text-quaternary, var(--color-text-tertiary));
}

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
.search-item.is-added { opacity: 0.5; cursor: default; }
.search-item-left { flex: 1; display: flex; gap: 8px; align-items: baseline; }
.search-code { font-size: 13px; font-weight: 600; color: var(--color-text-primary); font-variant-numeric: tabular-nums; }
.search-name { font-size: 12px; color: var(--color-text-secondary); }
.search-type { font-size: 10px; color: var(--color-text-tertiary); }
.search-market { font-size: 10px; padding: 1px 5px; background: var(--color-bg-secondary); border-radius: 3px; color: var(--color-text-tertiary); }
.add-icon { color: var(--color-accent); flex-shrink: 0; }
.added-label { font-size: 10px; color: var(--color-text-tertiary); }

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
.lh-count { font-size: 11px; color: var(--color-text-tertiary); }
.lh-refresh-status {
  margin-left: auto;
  font-size: 10px;
  color: var(--color-text-tertiary);
  font-variant-numeric: tabular-nums;
}
.lh-btn {
  width: 26px; height: 26px;
  border: 1px solid var(--color-border); background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
}
.lh-btn:hover { background: var(--color-bg-secondary); }
.lh-btn.active { background: var(--color-accent); color: #fff; border-color: var(--color-accent); }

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
.setting-label { font-size: 12px; color: var(--color-text-secondary); min-width: 80px; }
.setting-input {
  width: 52px;
  padding: 3px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  text-align: center;
}
.setting-unit { font-size: 12px; color: var(--color-text-tertiary); }
.setting-note { font-size: 10px; color: var(--color-text-quaternary, var(--color-text-tertiary)); }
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
.sr-name-row { display: flex; align-items: center; gap: 4px; }
.sr-stockname { font-size: 13px; font-weight: 500; color: var(--color-text-primary); }
.sr-tag {
  font-size: 9px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(59,130,246,0.1);
  color: #3b82f6;
  font-weight: 500;
  line-height: 16px;
}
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
.empty-hint { font-size: 11px; color: var(--color-text-quaternary, var(--color-text-tertiary)); }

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
.interval-hint { font-size: 10px; color: var(--color-text-quaternary, var(--color-text-tertiary)); margin-left: auto; }

/* 通用 */
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
