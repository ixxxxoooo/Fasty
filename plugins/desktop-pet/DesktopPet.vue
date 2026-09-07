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
.pet-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  background: transparent !important;
  user-select: none;
  overflow: visible;
  cursor: grab;
  padding-bottom: 4px;
}
.pet-stage:active {
  cursor: grabbing;
}

/* HUD 操作条 */
.pet-hud {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%) translateY(-2px);
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.65);
  color: #fff;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s;
  z-index: 10;
  white-space: nowrap;
}
.pet-hud.show {
  opacity: 1;
  pointer-events: auto;
}
.hud-name {
  font-size: 9px;
  font-weight: 600;
}
.hud-btn {
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.hud-btn:hover {
  background: rgba(255, 255, 255, 0.35);
}
.hud-btn.danger:hover {
  background: #e11d48;
}

/* 气泡 */
.bubble {
  margin-bottom: 2px;
  padding: 2px 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.92);
  font-size: 10px;
  color: #e85d8a;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  pointer-events: none;
  z-index: 2;
}

/* ─── 萌宠本体 ─── */
.girl {
  position: relative;
  width: 120px;
  height: 130px;
  animation: breathe 3s ease-in-out infinite;
  filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.18));
}
.mood-happy .girl {
  animation: bounce 0.5s ease;
}
.mood-wave .girl {
  animation: tilt 0.6s ease;
}
.mood-sleep .girl {
  animation: none;
  filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.14)) brightness(0.96);
}

/* 猫耳 */
.ear {
  position: absolute;
  top: 6px;
  width: 26px;
  height: 30px;
  background: linear-gradient(160deg, #ffc0cb, #ff9eb8);
  z-index: 0;
}
.ear.left {
  left: 18px;
  border-radius: 3px 50% 0 50%;
  transform: rotate(-15deg);
}
.ear.right {
  right: 18px;
  border-radius: 50% 3px 50% 0;
  transform: rotate(15deg);
}
.ear::after {
  content: '';
  position: absolute;
  inset: 5px 5px 8px;
  background: #ffe4ec;
  border-radius: inherit;
}

/* 头发 */
.hair-left,
.hair-right {
  position: absolute;
  top: 28px;
  width: 18px;
  height: 50px;
  background: linear-gradient(180deg, #7a5230, #5a3520);
  border-radius: 0 0 50% 50%;
  z-index: 3;
}
.hair-left {
  left: 10px;
}
.hair-right {
  right: 10px;
}

/* 头 */
.head {
  position: absolute;
  left: 50%;
  top: 18px;
  transform: translateX(-50%);
  width: 80px;
  height: 72px;
  border-radius: 50% 50% 44% 44%;
  background: radial-gradient(circle at 40% 30%, #ffe8d6 0%, #ffd4b8 50%, #f5c4a0 100%);
  z-index: 2;
}

/* 刘海 */
.head::before {
  content: '';
  position: absolute;
  top: -4px;
  left: 50%;
  transform: translateX(-50%);
  width: 82px;
  height: 28px;
  background: linear-gradient(180deg, #6a4225, #8a5c38);
  border-radius: 50% 50% 20% 20%;
  z-index: 5;
}

/* 眼睛 */
.eye {
  position: absolute;
  top: 30px;
  width: 14px;
  height: 16px;
  background: #fff;
  border-radius: 50%;
  border: 1.5px solid #3a2a22;
  z-index: 6;
  overflow: hidden;
}
.eye.left {
  left: 18px;
}
.eye.right {
  right: 18px;
}
.pupil {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 8px;
  height: 9px;
  background: radial-gradient(circle at 40% 35%, #6a3520, #2a1510);
  border-radius: 50%;
}
.shine {
  position: absolute;
  left: 3px;
  top: 3px;
  width: 4px;
  height: 4px;
  background: #fff;
  border-radius: 50%;
}
.eye.blink {
  height: 2px;
  top: 36px;
  border-radius: 2px;
  overflow: visible;
  border: none;
  background: #3a2a22;
}
.eye.blink .pupil,
.eye.blink .shine {
  display: none;
}

/* 腮红 */
.blush {
  position: absolute;
  top: 44px;
  width: 12px;
  height: 7px;
  background: rgba(255, 130, 160, 0.4);
  border-radius: 50%;
  filter: blur(1px);
  z-index: 6;
}
.blush.left {
  left: 10px;
}
.blush.right {
  right: 10px;
}

/* 嘴巴 */
.mouth {
  position: absolute;
  left: 50%;
  top: 50px;
  width: 10px;
  height: 5px;
  border: 1.5px solid #d4766a;
  border-top: none;
  border-radius: 0 0 10px 10px;
  transform: translateX(-50%);
  z-index: 6;
}
.mouth.happy,
.mouth.wave {
  width: 14px;
  height: 7px;
  background: #d4766a;
  border: none;
  border-radius: 0 0 10px 10px;
}
.mouth.sleep {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: none;
  background: #d4766a;
}

/* 身体 + 裙子 */
.body {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  width: 56px;
  height: 46px;
  background: #ffd4b8;
  border-radius: 12px 12px 0 0;
  z-index: 1;
}
.dress {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  width: 68px;
  height: 34px;
  background: linear-gradient(180deg, #ff8faf, #ff6b96);
  border-radius: 6px 6px 50% 50%;
  box-shadow: 0 2px 6px rgba(255, 107, 150, 0.3);
}
.dress::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 12px;
  height: 8px;
  background: #fff;
  border-radius: 0 0 6px 6px;
  opacity: 0.6;
}

@keyframes breathe {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-2px) scale(1.015);
  }
}
@keyframes bounce {
  0% {
    transform: scale(1);
  }
  40% {
    transform: scale(1.06) translateY(-5px);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes tilt {
  0%,
  100% {
    transform: rotate(0);
  }
  30% {
    transform: rotate(-6deg);
  }
  60% {
    transform: rotate(6deg);
  }
}
</style>
