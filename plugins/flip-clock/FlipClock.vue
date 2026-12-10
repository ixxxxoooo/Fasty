<!-- @author ixxxxoooo -->
<!-- 复古翻页时钟与日期主组件 — 支持悬浮、置顶、动态3D翻页、无标题栏与HUD操作 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import type { DateDisplay } from './timeUtils';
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
import { getCurrent, setAlwaysOnTop, setSize } from '@/composables/usePluginWindow';
import { logger } from '@/utils/logger';
import FlipCard from './components/FlipCard.vue';
import { formatDisplayDate, formatTimeDigits } from './timeUtils';

/** 宿主注入的数据容器（自动同步至 SQLite plugin_data 表） */
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const injectedPluginData = inject<Ref<Record<string, any>> | Record<string, any>>('pluginData');

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
function getStorage(): Record<string, any> {
  if (injectedPluginData && 'value' in injectedPluginData) {
    // eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
    return (injectedPluginData as Ref<Record<string, any>>).value;
  }
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
  return (injectedPluginData as Record<string, any>) || {};
}

// ─── 用户配置状态 ───
const showSeconds = ref(true);
const hour12 = ref(false);
const showDate = ref(true);
const miniMode = ref(false);
const soundEnabled = ref(false);
const theme = ref<'system' | 'classic-dark' | 'vintage-cream' | 'cyber-dark'>('system');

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
    const AudioCtxClass
      = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
  catch (e: unknown) {
    logger.debug('flip-clock', '播放翻页音效失败', e);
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
    const win = getCurrent();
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

    await setSize(targetW, targetH);
  }
  catch (e: unknown) {
    logger.debug('flip-clock', '调整窗口尺寸失败（非 Tauri 环境可忽略）', e);
  }
}

// 状态变更时自动扩展/收缩窗口宽度与高度
watch([showSeconds, miniMode, hour12, showDate], () => {
  void updateWindowSize();
});

// ─── 窗口控制与置顶 ───
async function togglePin() {
  try {
    pinned.value = !pinned.value;
    await setAlwaysOnTop(pinned.value);
  }
  catch (e) {
    logger.warn('flip-clock', '置顶切换失败', e);
  }
}

async function closeClock() {
  try {
    const win = getCurrent();
    if (win.label !== 'launcher') {
      await win.destroy();
    }
  }
  catch (e) {
    logger.warn('flip-clock', '关闭时钟窗口失败', e);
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
    const win = getCurrent();
    if (win.label !== 'launcher') {
      pinned.value = true;
      await setAlwaysOnTop(true);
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
    class="flip-clock-root"
    :class="[`theme-${theme}`, { 'is-mini': miniMode }]"
    data-tauri-drag-region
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
      <div v-if="showSettings" class="settings-drawer" @click.stop @mousedown.stop>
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
              <button class="theme-btn" :class="{ active: theme === 'system' }" @click="theme = 'system'">
                {{ $t('flipClock.themes.system') }}
              </button>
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
@import './FlipClock.css';
</style>
