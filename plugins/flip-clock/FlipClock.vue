<!-- @author ixxxxoooo -->
<!-- 复古翻页时钟与日期主组件 — 支持悬浮、置顶、动态3D翻页、无标题栏与HUD操作 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import type { DateDisplay } from './timeUtils';
import { LogicalSize } from '@tauri-apps/api/dpi';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  Clock,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Settings as SettingsIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { logger } from '@/utils/logger';
import FlipCard from './components/FlipCard.vue';
import { formatDisplayDate, formatTimeDigits } from './timeUtils';

/** 宿主注入的数据容器（自动同步至 SQLite plugin_data 表） */
const injectedPluginData = inject<Ref<Record<string, any>> | Record<string, any>>('pluginData');

function getStorage(): Record<string, any> {
  if (injectedPluginData && 'value' in injectedPluginData) {
    return (injectedPluginData as Ref<Record<string, any>>).value;
  }
  return (injectedPluginData as Record<string, any>) || {};
}

// ─── 用户配置状态 ───
const showSeconds = ref(true);
const hour12 = ref(false);
const showDate = ref(true);
const miniMode = ref(false);
const soundEnabled = ref(false);
const theme = ref<'classic-dark' | 'vintage-cream' | 'cyber-dark'>('classic-dark');

// ─── 界面交互状态 ───
const showHud = ref(false);
const showSettings = ref(false);
const pinned = ref(true);

// ─── 时钟核心数据 ───
const now = ref(new Date());
let timer: ReturnType<typeof setInterval> | null = null;

const timeDigits = computed(() => formatTimeDigits(now.value, hour12.value));
const dateInfo = computed<DateDisplay>(() => formatDisplayDate(now.value));

/** 将 2 位字符串拆分为单张翻页卡片数字 */
const h1 = computed(() => timeDigits.value.hours.charAt(0));
const h2 = computed(() => timeDigits.value.hours.charAt(1));
const m1 = computed(() => timeDigits.value.minutes.charAt(0));
const m2 = computed(() => timeDigits.value.minutes.charAt(1));
const s1 = computed(() => timeDigits.value.seconds.charAt(0));
const s2 = computed(() => timeDigits.value.seconds.charAt(1));

// ─── 简易物理音频合成器：模拟机械卡片翻折咔哒声 ───
let audioCtx: AudioContext | null = null;
function playFlipSound() {
  if (!soundEnabled.value)
    return;
  try {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass)
      return;
    if (!audioCtx)
      audioCtx = new AudioCtxClass();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const nowTime = audioCtx.currentTime;

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, nowTime);
    osc.frequency.exponentialRampToValueAtTime(40, nowTime + 0.04);

    gain.gain.setValueAtTime(0.18, nowTime);
    gain.gain.exponentialRampToValueAtTime(0.001, nowTime + 0.045);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(nowTime);
    osc.stop(nowTime + 0.05);
  }
  catch {
    // 忽略音频异常
  }
}

// 秒数变化时播放音效
watch(s2, () => {
  playFlipSound();
});

// ─── 数据读取与保存 ───
function loadSavedSettings() {
  const store = getStorage();
  if (typeof store.showSeconds === 'boolean')
    showSeconds.value = store.showSeconds;
  if (typeof store.hour12 === 'boolean')
    hour12.value = store.hour12;
  if (typeof store.showDate === 'boolean')
    showDate.value = store.showDate;
  if (typeof store.miniMode === 'boolean')
    miniMode.value = store.miniMode;
  if (typeof store.soundEnabled === 'boolean')
    soundEnabled.value = store.soundEnabled;
  if (store.theme)
    theme.value = store.theme;
}

function saveSettings() {
  const store = getStorage();
  store.showSeconds = showSeconds.value;
  store.hour12 = hour12.value;
  store.showDate = showDate.value;
  store.miniMode = miniMode.value;
  store.soundEnabled = soundEnabled.value;
  store.theme = theme.value;
}

watch([showSeconds, hour12, showDate, miniMode, soundEnabled, theme], saveSettings);

/**
 * 根据当前模式（普通/迷你）、是否显秒、是否 12 小时制、是否显示日期动态自适应窗口尺寸
 */
async function updateWindowSize() {
  try {
    const win = getCurrentWebviewWindow();
    if (win.label === 'launcher')
      return;

    let targetW = 540;
    let targetH = 210;

    if (miniMode.value) {
      targetH = 130;
      targetW = showSeconds.value ? 390 : 280;
      if (hour12.value)
        targetW += 32;
    }
    else {
      targetH = showDate.value ? 210 : 190;
      targetW = showSeconds.value ? 540 : 380;
      if (hour12.value)
        targetW += 36;
    }

    await win.setSize(new LogicalSize(targetW, targetH));
  }
  catch (e) {
    // 忽略非 Tauri 运行环境错误
  }
}

// 状态变更时自动扩展/收缩窗口宽度与高度
watch([showSeconds, miniMode, hour12, showDate], () => {
  void updateWindowSize();
});

// ─── 窗口控制与置顶 ───
async function togglePin() {
  try {
    const win = getCurrentWebviewWindow();
    pinned.value = !pinned.value;
    await win.setAlwaysOnTop(pinned.value);
  }
  catch (e) {
    logger.warn('flip-clock', '置顶切换失败', e);
  }
}

async function closeClock() {
  try {
    const win = getCurrentWebviewWindow();
    if (win.label !== 'launcher') {
      await win.destroy();
    }
  }
  catch (e) {
    logger.warn('flip-clock', '关闭时钟窗口失败', e);
  }
}

async function handleHeaderMouseDown(e: MouseEvent) {
  if ((e.target as HTMLElement).closest('button, input, select, .hud-btn, .settings-modal'))
    return;
  if (e.button !== 0)
    return;
  try {
    const win = getCurrentWebviewWindow();
    await win.startDragging();
  }
  catch (e) {
    logger.warn('flip-clock', '窗口拖拽启动失败', e);
  }
}

function handleRootMouseLeave() {
  if (!showSettings.value) {
    showHud.value = false;
  }
}

function closeSettings() {
  showSettings.value = false;
  showHud.value = false;
}

onMounted(async () => {
  loadSavedSettings();
  void updateWindowSize();

  timer = setInterval(() => {
    now.value = new Date();
  }, 500);

  try {
    const win = getCurrentWebviewWindow();
    if (win.label !== 'launcher') {
      pinned.value = true;
      await win.setAlwaysOnTop(true);
    }
  }
  catch (e) {
    logger.warn('flip-clock', '初始化窗口置顶失败', e);
  }
});

onUnmounted(() => {
  if (timer)
    clearInterval(timer);
  if (audioCtx) {
    void audioCtx.close();
    audioCtx = null;
  }
});
</script>

<template>
  <div
    class="flip-clock-root" :class="[`theme-${theme}`, { 'is-mini': miniMode }]"
    data-tauri-drag-region
    @mousedown="handleHeaderMouseDown"
    @mouseenter="showHud = true"
    @mouseleave="handleRootMouseLeave"
  >
    <!-- 悬停操作胶囊（HUD）：平时透明无干扰，鼠标悬停优雅滑入 -->
    <header class="clock-hud" :class="{ 'hud-visible': showHud || showSettings }">
      <div class="hud-left" data-tauri-drag-region>
        <span class="hud-brand">FLIP CLOCK</span>
      </div>

      <div class="hud-actions">
        <!-- 迷你 / 完整模式切换 -->
        <button
          class="hud-btn"
          :title="miniMode ? $t('flipClock.fullMode') : $t('flipClock.miniMode')"
          @click.stop="miniMode = !miniMode"
        >
          <Maximize2 v-if="miniMode" :size="13" />
          <Minimize2 v-else :size="13" />
        </button>

        <!-- 快速秒显隐切换 -->
        <button
          class="hud-btn"
          :class="{ active: showSeconds }"
          :title="$t('flipClock.showSeconds')"
          @click.stop="showSeconds = !showSeconds"
        >
          <Clock :size="13" />
        </button>

        <!-- 快速声音切换 -->
        <button
          class="hud-btn"
          :class="{ active: soundEnabled }"
          :title="$t('flipClock.sound')"
          @click.stop="soundEnabled = !soundEnabled"
        >
          <Volume2 v-if="soundEnabled" :size="13" />
          <VolumeX v-else :size="13" />
        </button>

        <!-- 置顶图钉 -->
        <button
          class="hud-btn"
          :class="{ active: pinned }"
          :title="pinned ? $t('flipClock.unpin') : $t('flipClock.pin')"
          @click.stop="togglePin"
        >
          <PinOff v-if="pinned" :size="13" />
          <Pin v-else :size="13" />
        </button>

        <!-- 设置面板呼出 -->
        <button
          class="hud-btn"
          :class="{ active: showSettings }"
          :title="$t('flipClock.settings')"
          @click.stop="showSettings = !showSettings"
        >
          <SettingsIcon :size="13" />
        </button>

        <!-- 关闭独立悬浮窗 -->
        <button class="hud-btn danger" :title="$t('flipClock.close')" @click.stop="closeClock">
          <X :size="13" />
        </button>
      </div>
    </header>

    <!-- 主展示舞台 -->
    <main class="clock-stage" data-tauri-drag-region>
      <!-- 时钟区 -->
      <div class="clock-display" data-tauri-drag-region>
        <!-- 12小时制 AM / PM 复古标牌 -->
        <div v-if="hour12" class="ampm-badge">
          <span>{{ timeDigits.ampm }}</span>
        </div>

        <!-- 小时卡片对 -->
        <div class="card-group">
          <FlipCard :value="h1" :size="miniMode ? 'mini' : 'normal'" />
          <FlipCard :value="h2" :size="miniMode ? 'mini' : 'normal'" />
        </div>

        <!-- 经典跳动冒号分割 -->
        <div class="flip-colon" :class="{ 'mini-colon': miniMode }">
          <span class="colon-dot" />
          <span class="colon-dot" />
        </div>

        <!-- 分钟卡片对 -->
        <div class="card-group">
          <FlipCard :value="m1" :size="miniMode ? 'mini' : 'normal'" />
          <FlipCard :value="m2" :size="miniMode ? 'mini' : 'normal'" />
        </div>

        <!-- 秒钟卡片对（可设置开关） -->
        <template v-if="showSeconds">
          <div class="flip-colon" :class="{ 'mini-colon': miniMode }">
            <span class="colon-dot" />
            <span class="colon-dot" />
          </div>
          <div class="card-group seconds-group">
            <FlipCard :value="s1" :size="miniMode ? 'mini' : 'normal'" />
            <FlipCard :value="s2" :size="miniMode ? 'mini' : 'normal'" />
          </div>
        </template>
      </div>

      <!-- 机械日期翻牌区（非 mini 模式且开启日期时展示） -->
      <div v-if="!miniMode && showDate" class="date-display" data-tauri-drag-region>
        <div class="date-plate">
          <span class="plate-year">{{ dateInfo.year }}</span>
          <span class="plate-dot">·</span>
          <span class="plate-month-day">{{ dateInfo.month }}/{{ dateInfo.day }}</span>
          <span class="plate-badge">{{ $t(`flipClock.days.${dateInfo.dayOfWeekKey}`) }}</span>
        </div>
      </div>
    </main>

    <!-- 设置面板抽屉（从下方优雅浮现） -->
    <transition name="drawer">
      <div v-if="showSettings" class="settings-drawer" @click.stop>
        <div class="settings-head">
          <span class="settings-title">{{ $t('flipClock.settings') }}</span>
          <button class="settings-close" @click="closeSettings">
            <X :size="14" />
          </button>
        </div>

        <div class="settings-body">
          <!-- 显示秒 -->
          <label class="setting-row">
            <span>{{ $t('flipClock.showSeconds') }}</span>
            <input v-model="showSeconds" type="checkbox" class="toggle-checkbox">
          </label>

          <!-- 12 小时制 -->
          <label class="setting-row">
            <span>{{ $t('flipClock.hour12') }}</span>
            <input v-model="hour12" type="checkbox" class="toggle-checkbox">
          </label>

          <!-- 显示日期 -->
          <label class="setting-row">
            <span>{{ $t('flipClock.showDate') }}</span>
            <input v-model="showDate" type="checkbox" class="toggle-checkbox">
          </label>

          <!-- 翻页音效 -->
          <label class="setting-row">
            <span>{{ $t('flipClock.sound') }}</span>
            <input v-model="soundEnabled" type="checkbox" class="toggle-checkbox">
          </label>

          <!-- 外观主题选择 -->
          <div class="setting-col">
            <span class="setting-label">{{ $t('flipClock.theme') }}</span>
            <div class="theme-options">
              <button class="theme-btn" :class="{ active: theme === 'classic-dark' }" @click="theme = 'classic-dark'">
                {{ $t('flipClock.themes.classicDark') }}
              </button>
              <button class="theme-btn" :class="{ active: theme === 'vintage-cream' }" @click="theme = 'vintage-cream'">
                {{ $t('flipClock.themes.vintageCream') }}
              </button>
              <button class="theme-btn" :class="{ active: theme === 'cyber-dark' }" @click="theme = 'cyber-dark'">
                {{ $t('flipClock.themes.cyberDark') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
/* ─── 主题配色变量注入 ─── */
.flip-clock-root {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  user-select: none;
  border-radius: 12px;
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

/* 经典暗黑黑胶主题 (Fliqlo) */
.theme-classic-dark {
  background: rgba(18, 18, 20, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.08);
  --flip-card-bg: #1a1a1c;
  --flip-text-color: #f2f2f4;
  --flip-radius: 8px;
  --hud-fg: #9e9ea4;
  --hud-bg: rgba(36, 36, 40, 0.7);
  --plate-bg: rgba(255, 255, 255, 0.04);
}

/* 复古奶油米白主题 (70s Desktop Clock) */
.theme-vintage-cream {
  background: rgba(240, 235, 224, 0.94);
  border: 1px solid rgba(0, 0, 0, 0.08);
  --flip-card-bg: #eae3d2;
  --flip-text-color: #2b2520;
  --flip-radius: 8px;
  --hud-fg: #6e6459;
  --hud-bg: rgba(218, 210, 196, 0.8);
  --plate-bg: rgba(0, 0, 0, 0.05);
}

/* 赛博深黑数显主题 (Amber Glow) */
.theme-cyber-dark {
  background: rgba(10, 10, 12, 0.96);
  border: 1px solid rgba(255, 140, 0, 0.2);
  --flip-card-bg: #121214;
  --flip-text-color: #ff9900;
  --flip-radius: 6px;
  --hud-fg: #d97d00;
  --hud-bg: rgba(255, 140, 0, 0.12);
  --plate-bg: rgba(255, 140, 0, 0.06);
}

/* ─── 悬停浮动控制条 (HUD) ─── */
.clock-hud {
  position: absolute;
  top: 8px;
  left: 12px;
  right: 12px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  z-index: 50;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-4px);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.clock-hud.hud-visible {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.hud-left {
  display: flex;
  align-items: center;
}

.hud-brand {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.5px;
  color: var(--hud-fg);
  opacity: 0.7;
}

.hud-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--hud-bg);
  padding: 2px 4px;
  border-radius: 14px;
  backdrop-filter: blur(12px);
  -webkit-app-region: no-drag;
}

.hud-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--hud-fg);
  border-radius: 50%;
  cursor: pointer;
  transition: all 0.12s;
  -webkit-app-region: no-drag;
}

.hud-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  color: var(--flip-text-color);
}

.hud-btn.active {
  color: #3b82f6;
  background: rgba(59, 130, 246, 0.18);
}

.hud-btn.danger:hover {
  background: rgba(239, 68, 68, 0.25);
  color: #ef4444;
}

/* ─── 舞台区域 ─── */
.clock-stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 16px 16px;
  gap: 16px;
  width: 100%;
  box-sizing: border-box;
}

.is-mini .clock-stage {
  padding: 16px 12px 12px;
  gap: 0;
}

.clock-display {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-shrink: 0;
}

.card-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

/* AM / PM 标牌 */
.ampm-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--flip-card-bg);
  color: var(--flip-text-color);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  margin-right: 4px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

/* 经典复古跳动冒号 */
.flip-colon {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 0 4px;
  opacity: 0.75;
}

.flip-colon.mini-colon {
  gap: 10px;
}

.colon-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--flip-text-color);
  box-shadow: 0 0 6px rgba(0, 0, 0, 0.5);
  animation: colonBlink 1s infinite steps(1, start);
}

@keyframes colonBlink {
  50% {
    opacity: 0.25;
  }
}

/* ─── 日期展示 ─── */
.date-display {
  display: flex;
  align-items: center;
  justify-content: center;
}

.date-plate {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 14px;
  border-radius: 20px;
  background: var(--plate-bg);
  border: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  font-weight: 600;
  color: var(--hud-fg);
  letter-spacing: 0.5px;
}

.plate-year {
  opacity: 0.8;
}

.plate-dot {
  opacity: 0.5;
}

.plate-month-day {
  color: var(--flip-text-color);
  font-weight: 700;
}

.plate-badge {
  padding: 1px 6px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.1);
  color: var(--flip-text-color);
  font-size: 11px;
}

/* ─── 抽屉设置面板 ─── */
.settings-drawer {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--flip-card-bg);
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  padding: 12px 16px 14px;
  border-radius: 12px 12px 0 0;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.4);
  z-index: 100;
  -webkit-app-region: no-drag;
  box-sizing: border-box;
}

.settings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.settings-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--flip-text-color);
}

.settings-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  background: transparent;
  color: var(--hud-fg);
  border-radius: 50%;
  cursor: pointer;
}

.settings-close:hover {
  background: rgba(255, 255, 255, 0.1);
  color: var(--flip-text-color);
}

.settings-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 4px;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

/* 抽屉在尺寸不足时的优雅细胶囊滚动条 */
.settings-body::-webkit-scrollbar {
  width: 4px;
}

.settings-body::-webkit-scrollbar-track {
  background: transparent;
}

.settings-body::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.18);
  border-radius: 4px;
}

.settings-body::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.35);
}

/* 复古奶油米白主题下的适配 */
.theme-vintage-cream .settings-head {
  border-bottom-color: rgba(0, 0, 0, 0.06);
}

.theme-vintage-cream .settings-body::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.16);
}

.theme-vintage-cream .settings-body::-webkit-scrollbar-thumb:hover {
  background: rgba(0, 0, 0, 0.3);
}

/* 迷你模式下的抽屉紧凑适配 */
.is-mini .settings-drawer {
  padding: 8px 12px 10px;
}

.is-mini .settings-head {
  margin-bottom: 6px;
  padding-bottom: 4px;
}

.is-mini .settings-body {
  gap: 8px;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--flip-text-color);
  cursor: pointer;
}

.setting-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}

.setting-label {
  font-size: 12px;
  color: var(--hud-fg);
}

.theme-options {
  display: flex;
  gap: 6px;
}

.theme-btn {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.04);
  color: var(--hud-fg);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.1s;
}

.theme-btn.active {
  border-color: #3b82f6;
  background: rgba(59, 130, 246, 0.2);
  color: var(--flip-text-color);
}

/* 原生美化开关 */
.toggle-checkbox {
  width: 34px;
  height: 18px;
  appearance: none;
  background: rgba(255, 255, 255, 0.15);
  border-radius: 10px;
  position: relative;
  cursor: pointer;
  outline: none;
  transition: background 0.2s;
}

.toggle-checkbox:checked {
  background: #3b82f6;
}

.toggle-checkbox::before {
  content: '';
  position: absolute;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  top: 2px;
  left: 2px;
  background: #ffffff;
  transition: transform 0.2s;
}

.toggle-checkbox:checked::before {
  transform: translateX(16px);
}

/* 抽屉过渡动画 */
.drawer-enter-active,
.drawer-leave-active {
  transition:
    transform 0.22s cubic-bezier(0.16, 1, 0.3, 1),
    opacity 0.22s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  transform: translateY(100%);
  opacity: 0;
}
</style>
