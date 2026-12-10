<!-- @author ixxxxoooo -->
<!-- 桌面宠物 — 瓦力风格原创小机器人，透明异形，全区域可拖动 -->
<script setup lang="ts">
import { Pin, PinOff, X } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { getCurrent, setAlwaysOnTop } from '@/composables/usePluginWindow';
import { logger } from '@/utils/logger';

const { t, tm } = useI18n();
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});

type Mood = 'idle' | 'happy' | 'sleep' | 'wave' | 'dance' | 'look' | 'jump';

/** 随机动作的间隔区间（毫秒） */
const MIN_ACTION_INTERVAL_MS = 6000;
const MAX_ACTION_INTERVAL_MS = 16000;
/** 一句台词的展示时长（毫秒） */
const SPEECH_DURATION_MS = 3600;

const mood = ref<Mood>('idle');
const love = ref(0);
const pinned = ref(true);
const petName = ref('');
const showHud = ref(false);
/** 当前随机台词（为空时气泡显示情绪文案） */
const speech = ref('');

let moodTimer: ReturnType<typeof setTimeout> | null = null;
let actionTimer: ReturnType<typeof setTimeout> | null = null;
let speechTimer: ReturnType<typeof setTimeout> | null = null;

const moodLabel = computed(() => {
  switch (mood.value) {
    case 'happy':
      return t('desktopPet.moodHappy');
    case 'sleep':
      return t('desktopPet.moodSleep');
    case 'wave':
      return t('desktopPet.moodWave');
    case 'dance':
      return t('desktopPet.moodDance');
    case 'look':
      return t('desktopPet.moodLook');
    case 'jump':
      return t('desktopPet.moodJump');
    default:
      return t('desktopPet.moodIdle');
  }
});

function loadData() {
  if (pluginData?.petName)
    petName.value = pluginData.petName;
  if (typeof pluginData?.love === 'number')
    love.value = pluginData.love;
}

function saveData() {
  pluginData.petName = petName.value;
  pluginData.love = love.value;
}

function setMood(next: Mood, ms = 1800) {
  mood.value = next;
  if (moodTimer)
    clearTimeout(moodTimer);
  moodTimer = setTimeout(() => {
    mood.value = 'idle';
  }, ms);
}

/**
 * 生成 [min, max) 区间内的随机整数
 * @param min 最小值（含）
 * @param max 最大值（不含）
 */
function randomBetween(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min));
}

/** 随机说一句奇怪台词 */
function speak() {
  const lines = tm('desktopPet.speechLines') as unknown;
  if (!Array.isArray(lines) || lines.length === 0)
    return;
  speech.value = String(lines[Math.floor(Math.random() * lines.length)]);
  if (speechTimer)
    clearTimeout(speechTimer);
  speechTimer = setTimeout(() => {
    speech.value = '';
  }, SPEECH_DURATION_MS);
}

/**
 * 按概率决定是否说一句台词
 * @param probability 触发概率 0~1
 */
function maybeSpeak(probability: number) {
  if (Math.random() < probability)
    speak();
}

/** 随机做一个动作或说一句台词（仅在空闲时触发，不打断进行中的动作） */
function performRandomAction() {
  if (mood.value !== 'idle')
    return;
  const roll = Math.random();
  if (roll < 0.18) {
    setMood('dance', 2600);
    maybeSpeak(0.6);
  }
  else if (roll < 0.34) {
    setMood('wave', 1600);
    maybeSpeak(0.7);
  }
  else if (roll < 0.48) {
    setMood('jump', 900);
    maybeSpeak(0.35);
  }
  else if (roll < 0.62) {
    setMood('look', 2600);
    maybeSpeak(0.3);
  }
  else if (roll < 0.74) {
    setMood('sleep', 4200);
    maybeSpeak(0.15);
  }
  else if (roll < 0.9) {
    maybeSpeak(1);
  }
}

/** 以随机间隔循环调度下一个自主动作 */
function scheduleNextAction() {
  if (actionTimer)
    clearTimeout(actionTimer);
  actionTimer = setTimeout(
    () => {
      performRandomAction();
      scheduleNextAction();
    },
    randomBetween(MIN_ACTION_INTERVAL_MS, MAX_ACTION_INTERVAL_MS),
  );
}

function petClick() {
  love.value += 1;
  saveData();
  setMood(love.value % 5 === 0 ? 'wave' : 'happy', 1600);
  maybeSpeak(0.5);
}

function onPetEnter() {
  showHud.value = true;
}
function onPetLeave() {
  showHud.value = false;
}

async function togglePin() {
  try {
    pinned.value = !pinned.value;
    await setAlwaysOnTop(pinned.value);
  }
  catch (e) {
    logger.error('desktop-pet', '置顶失败', e);
  }
}

async function closePet() {
  try {
    const win = getCurrent();
    if (win.label !== 'launcher')
      await win.destroy();
  }
  catch (e) {
    logger.warn('desktop-pet', '关闭宠物窗口失败', e);
  }
}

/** 窗口不可见时暂停自主动作，可见后恢复，避免后台空转耗电 */
function onVisibilityChange() {
  if (document.hidden) {
    if (actionTimer)
      clearTimeout(actionTimer);
    actionTimer = null;
  }
  else if (!actionTimer) {
    scheduleNextAction();
  }
}

onMounted(async () => {
  document.addEventListener('visibilitychange', onVisibilityChange);
  loadData();
  if (!petName.value)
    petName.value = t('desktopPet.defaultName');
  try {
    const win = getCurrent();
    if (win.label !== 'launcher') {
      pinned.value = true;
      await setAlwaysOnTop(true);
    }
  }
  catch (e) {
    logger.warn('desktop-pet', '初始化窗口置顶失败', e);
  }

  scheduleNextAction();
});

onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (moodTimer)
    clearTimeout(moodTimer);
  if (actionTimer)
    clearTimeout(actionTimer);
  if (speechTimer)
    clearTimeout(speechTimer);
});
</script>

<template>
  <div
    class="pet-stage"
    :class="`mood-${mood}`"
    data-tauri-drag-region
    @mouseenter="onPetEnter"
    @mouseleave="onPetLeave"
    @click="petClick"
  >
    <!-- 悬浮操作条：鼠标悬停才出 -->
    <div class="pet-hud" :class="{ show: showHud }" @click.stop>
      <span class="hud-name">{{ petName }} · ♡{{ love }}</span>
      <button class="hud-btn" :title="pinned ? $t('desktopPet.unpin') : $t('desktopPet.pin')" @click="togglePin">
        <PinOff v-if="pinned" :size="10" />
        <Pin v-else :size="10" />
      </button>
      <button class="hud-btn danger" :title="$t('desktopPet.close')" @click="closePet">
        <X :size="10" />
      </button>
    </div>

    <!-- 气泡：随机台词优先，否则显示情绪文案 -->
    <div class="bubble" :class="{ speaking: !!speech }">
      {{ speech || moodLabel }}
    </div>

    <!-- 机器人本体（内联 SVG，透明背景） -->
    <div class="robot" data-tauri-drag-region>
      <svg viewBox="0 0 140 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- 地面投影 -->
        <ellipse class="shadow" cx="70" cy="153" rx="44" ry="6" />

        <!-- 左臂 / 右臂（在身体之后，先绘制） -->
        <g class="arm arm-left">
          <rect class="arm-limb" x="15" y="72" width="11" height="32" rx="5.5" />
          <circle class="arm-joint" cx="20.5" cy="104" r="5" />
          <rect class="arm-claw" x="15" y="107" width="11" height="8" rx="3" />
        </g>
        <g class="arm arm-right">
          <rect class="arm-limb" x="114" y="72" width="11" height="32" rx="5.5" />
          <circle class="arm-joint" cx="119.5" cy="104" r="5" />
          <rect class="arm-claw" x="114" y="107" width="11" height="8" rx="3" />
        </g>

        <!-- 履带 -->
        <g class="treads">
          <rect class="tread" x="8" y="114" width="44" height="36" rx="14" />
          <rect class="tread-inner" x="15" y="121" width="30" height="22" rx="10" />
          <circle class="wheel" cx="21" cy="132" r="4.5" />
          <circle class="wheel" cx="39" cy="132" r="4.5" />
          <rect class="tread" x="88" y="114" width="44" height="36" rx="14" />
          <rect class="tread-inner" x="95" y="121" width="30" height="22" rx="10" />
          <circle class="wheel" cx="101" cy="132" r="4.5" />
          <circle class="wheel" cx="119" cy="132" r="4.5" />
        </g>

        <!-- 身体 -->
        <g class="body">
          <rect class="body-main" x="26" y="62" width="88" height="64" rx="13" />
          <rect class="body-panel" x="38" y="74" width="64" height="42" rx="7" />
          <circle class="indicator" cx="70" cy="86" r="4.5" />
          <line class="vent" x1="46" y1="100" x2="94" y2="100" />
          <line class="vent" x1="46" y1="106" x2="94" y2="106" />
          <circle class="bolt" cx="32" cy="76" r="2" />
          <circle class="bolt" cx="108" cy="76" r="2" />
        </g>

        <!-- 脖子 -->
        <rect class="neck" x="61" y="50" width="18" height="16" rx="5" />

        <!-- 头部双筒眼 -->
        <g class="head">
          <!-- 头顶嫩芽 -->
          <g class="sprout">
            <path class="stem" d="M94 24 q2 -8 8 -10" />
            <path class="leaf" d="M102 15 q7 -4 10 2 q-7 4 -10 -2 z" />
            <path class="leaf" d="M94 24 q-4 -7 -12 -6 q1 8 12 6 z" />
          </g>
          <rect class="head-bar" x="30" y="22" width="80" height="36" rx="17" />

          <g class="eye eye-left">
            <g class="eye-open">
              <circle class="eye-rim" cx="54" cy="40" r="17" />
              <circle class="eye-lens" cx="54" cy="40" r="12.5" />
              <circle class="eye-pupil" cx="54" cy="40" r="6.5" />
              <circle class="eye-glint" cx="49.5" cy="35.5" r="2.6" />
            </g>
            <path class="eye-happy" d="M42 42 Q54 32 66 42" />
            <path class="eye-sleep" d="M42 40 Q54 46 66 40" />
          </g>
          <g class="eye eye-right">
            <g class="eye-open">
              <circle class="eye-rim" cx="86" cy="40" r="17" />
              <circle class="eye-lens" cx="86" cy="40" r="12.5" />
              <circle class="eye-pupil" cx="86" cy="40" r="6.5" />
              <circle class="eye-glint" cx="81.5" cy="35.5" r="2.6" />
            </g>
            <path class="eye-happy" d="M74 42 Q86 32 98 42" />
            <path class="eye-sleep" d="M74 40 Q86 46 98 40" />
          </g>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
@import './DesktopPet.css';
</style>
