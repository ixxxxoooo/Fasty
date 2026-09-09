<!-- @author ixxxxoooo -->
<!-- 桌面宠物 — 可爱猫耳萌宠女孩，透明异形，全区域可拖动 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Pin, PinOff, X } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';

const { t } = useI18n();
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Ref<Record<string, any>>>('pluginData');

type Mood = 'idle' | 'happy' | 'sleep' | 'wave';

const mood = ref<Mood>('idle');
const love = ref(0);
const pinned = ref(true);
const petName = ref('');
const showHud = ref(false);

let moodTimer: ReturnType<typeof setTimeout> | null = null;
let idleTimer: ReturnType<typeof setInterval> | null = null;

const moodLabel = computed(() => {
  switch (mood.value) {
    case 'happy':
      return t('desktopPet.moodHappy');
    case 'sleep':
      return t('desktopPet.moodSleep');
    case 'wave':
      return t('desktopPet.moodWave');
    default:
      return t('desktopPet.moodIdle');
  }
});

function loadData() {
  if (pluginData?.value?.petName)
    petName.value = pluginData.value.petName;
  if (typeof pluginData?.value?.love === 'number')
    love.value = pluginData.value.love;
}

function saveData() {
  if (!pluginData?.value)
    return;
  pluginData.value.petName = petName.value;
  pluginData.value.love = love.value;
}

function setMood(next: Mood, ms = 1800) {
  mood.value = next;
  if (moodTimer)
    clearTimeout(moodTimer);
  moodTimer = setTimeout(() => {
    mood.value = 'idle';
  }, ms);
}

function petClick() {
  love.value += 1;
  saveData();
  setMood(love.value % 5 === 0 ? 'wave' : 'happy', 1600);
}

function onPetEnter() {
  showHud.value = true;
}
function onPetLeave() {
  showHud.value = false;
}

async function togglePin() {
  try {
    const win = getCurrentWebviewWindow();
    pinned.value = !pinned.value;
    await win.setAlwaysOnTop(pinned.value);
  }
  catch (e) {
    logger.error('desktop-pet', '置顶失败', e);
  }
}

async function closePet() {
  try {
    const win = getCurrentWebviewWindow();
    if (win.label !== 'launcher')
      await win.destroy();
  }
  catch (e) {
    logger.warn('desktop-pet', '关闭宠物窗口失败', e);
  }
}

onMounted(async () => {
  loadData();
  if (!petName.value)
    petName.value = t('desktopPet.defaultName');
  try {
    const win = getCurrentWebviewWindow();
    if (win.label !== 'launcher') {
      pinned.value = true;
      await win.setAlwaysOnTop(true);
    }
  }
  catch (e) {
    logger.warn('desktop-pet', '初始化窗口置顶失败', e);
  }

  idleTimer = setInterval(() => {
    if (mood.value !== 'idle')
      return;
    const r = Math.random();
    if (r > 0.82)
      setMood('wave', 1400);
    else if (r > 0.7)
      setMood('sleep', 3200);
  }, 8000);
});

onUnmounted(() => {
  if (moodTimer)
    clearTimeout(moodTimer);
  if (idleTimer)
    clearInterval(idleTimer);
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

    <!-- 气泡 -->
    <div class="bubble">
      {{ moodLabel }}
    </div>

    <!-- 萌宠女孩本体 -->
    <div class="girl" data-tauri-drag-region>
      <!-- 猫耳 -->
      <div class="ear left" />
      <div class="ear right" />
      <!-- 头发 -->
      <div class="hair-left" />
      <div class="hair-right" />
      <!-- 头 -->
      <div class="head">
        <!-- 眼睛 -->
        <div class="eye left" :class="{ blink: mood === 'sleep' }">
          <div class="pupil" />
          <div class="shine" />
        </div>
        <div class="eye right" :class="{ blink: mood === 'sleep' }">
          <div class="pupil" />
          <div class="shine" />
        </div>
        <!-- 腮红 -->
        <div class="blush left" />
        <div class="blush right" />
        <!-- 嘴巴 -->
        <div class="mouth" :class="mood" />
      </div>
      <!-- 身体 -->
      <div class="body">
        <div class="dress" />
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './DesktopPet.css';
</style>
