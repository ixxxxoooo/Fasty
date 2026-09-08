<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { DeepSeekSettings } from './types';
import { Bot, Check, ExternalLink, Pin, PinOff, RefreshCw, ShieldCheck, Sparkles, Trash2, Zap } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { hideWindow } from '@/services/tauri';
import {
  checkDeepSeekWindowActive,
  clearDeepSeekSession,
  DEEPSEEK_URL,
  DEFAULT_SETTINGS,
  focusDeepSeekWindow,
  loadSettings,
  openDeepSeekWindow,
  reloadDeepSeekSession,
  saveSettings,
  setDeepSeekAlwaysOnTop,
} from './deepseekUtils';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const settings = ref<DeepSeekSettings>({ ...DEFAULT_SETTINGS });
const isWindowActive = ref(false);
const isReloading = ref(false);
const isActionFeedback = ref(false);
const feedbackText = ref('');
let pollTimer: ReturnType<typeof setInterval> | null = null;

/** 是否处于设置面板模式（仅从悬浮工具栏设置按钮或明确 settings 命令进入时为 true） */
const isSettingsMode = computed(() => {
  return route?.query?.command === 'settings' || route?.query?.settings === '1';
});

/** 刷新窗口活跃状态 */
async function refreshActiveStatus() {
  isWindowActive.value = await checkDeepSeekWindowActive();
}

/** 默认启动：直达 DeepSeek 独立窗口，并自动隐藏启动器 */
async function launchAndHideLauncher() {
  try {
    await openDeepSeekWindow(settings.value);
    isWindowActive.value = true;
  }
  catch (e) {
    console.error('[deepseek] 唤起窗口失败:', e);
  }
  try {
    // 隐藏主启动器并复位路由，确保下次通过快捷键呼出 Launcher 时在搜索首页
    await router?.replace('/');
    await hideWindow();
  }
  catch {
    // 忽略
  }
}

/** 从设置面板返回会话窗口 */
async function handleBackToChat() {
  try {
    await focusDeepSeekWindow();
  }
  catch {
    await openDeepSeekWindow(settings.value);
  }
  try {
    await router?.replace('/');
    await hideWindow();
  }
  catch {
    // 忽略
  }
}

/** 重新加载网页会话 */
async function handleReload() {
  if (isReloading.value)
    return;
  isReloading.value = true;
  try {
    await reloadDeepSeekSession();
    showFeedback(t('deepseek.reloading'));
  }
  catch (e) {
    console.error('[deepseek] 刷新失败:', e);
  }
  finally {
    setTimeout(() => {
      isReloading.value = false;
    }, 800);
  }
}

/** 切换置顶状态 */
async function handleTogglePin() {
  const nextPin = !settings.value.alwaysOnTop;
  settings.value.alwaysOnTop = nextPin;
  await saveSettings(settings.value);
  await setDeepSeekAlwaysOnTop(nextPin);
  showFeedback(nextPin ? t('deepseek.pinWindow') : t('deepseek.unpinWindow'));
}

/** 切换进入时自动唤起配置 */
async function handleToggleAutoSummon() {
  settings.value.autoSummon = !settings.value.autoSummon;
  await saveSettings(settings.value);
}

/** 在系统默认外部浏览器中打开 DeepSeek */
async function handleOpenInExternalBrowser() {
  try {
    await fasty.shellOpenUrl(DEEPSEEK_URL);
    showFeedback(t('deepseek.openedInBrowser'));
  }
  catch (e) {
    console.error('[deepseek] 外部浏览器打开失败:', e);
    window.open(DEEPSEEK_URL, '_blank');
  }
}

/** 清除本地网页端会话状态与缓存 */
async function handleClearSession() {
  if (!window.confirm(t('deepseek.clearConfirm'))) {
    return;
  }
  try {
    await clearDeepSeekSession();
    showFeedback(t('deepseek.clearedSuccess'));
  }
  catch (e) {
    console.error('[deepseek] 清理会话失败:', e);
  }
}

function showFeedback(msg: string) {
  feedbackText.value = msg;
  isActionFeedback.value = true;
  setTimeout(() => {
    isActionFeedback.value = false;
  }, 1800);
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    void handleBackToChat();
  }
}

// 监听路由参数变化：若从设置切为直达会话，则自动唤起并隐藏 Launcher
if (route) {
  watch(
    () => route.query?.command,
    async (cmd) => {
      if (cmd !== 'settings' && route.query?.settings !== '1') {
        await launchAndHideLauncher();
      }
    },
  );
}

onMounted(async () => {
  settings.value = await loadSettings();
  await refreshActiveStatus();

  // 若非明确指定为设置模式，则默认直达：秒开独立浏览器会话并关闭 Launcher
  if (!isSettingsMode.value) {
    await launchAndHideLauncher();
    return;
  }

  window.addEventListener('keydown', handleKeydown);

  // 定时同步窗口活跃状态
  pollTimer = setInterval(() => {
    void refreshActiveStatus();
  }, 2000);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});
</script>

<template>
  <div class="deepseek-container">
    <!-- 顶部状态与品牌区 -->
    <header class="deepseek-header">
      <div class="brand-badge">
        <div class="brand-avatar">
          <Bot :size="28" class="brand-icon" />
          <span class="status-indicator" :class="{ active: isWindowActive }" />
        </div>
        <div class="brand-info">
          <div class="title-row">
            <h1 class="brand-title">
              {{ $t('deepseek.title') }}
            </h1>
            <span class="version-tag">Official Webview</span>
          </div>
          <p class="brand-desc">
            {{ $t('deepseek.subtitle') }}
          </p>
        </div>
      </div>

      <!-- 右侧快速状态 -->
      <div class="header-status-pill" :class="{ active: isWindowActive }">
        <span class="status-dot" />
        <span class="status-label">
          {{ isWindowActive ? $t('deepseek.statusActive') : $t('deepseek.statusReady') }}
        </span>
      </div>
    </header>

    <!-- 核心操作主卡片 -->
    <section class="hero-action-card">
      <div class="hero-content">
        <div class="hero-text-block">
          <h2 class="hero-heading">
            {{ isWindowActive ? $t('deepseek.statusActive') : $t('deepseek.launchSession') }}
          </h2>
          <p class="hero-subheading">
            {{ $t('deepseek.settingsDesc') }}
          </p>
        </div>
        <button class="primary-launch-btn" @click="handleBackToChat">
          <Bot :size="18" />
          <span>{{ $t('deepseek.backToChat') }}</span>
          <span class="enter-badge">Enter ↵</span>
        </button>
      </div>

      <!-- 快速控制工具栏 -->
      <div class="hero-toolbar">
        <button
          class="toolbar-action-btn"
          :class="{ active: settings.alwaysOnTop }"
          :title="settings.alwaysOnTop ? $t('deepseek.unpinWindow') : $t('deepseek.pinWindow')"
          @click="handleTogglePin"
        >
          <PinOff v-if="settings.alwaysOnTop" :size="14" />
          <Pin v-else :size="14" />
          <span>{{ settings.alwaysOnTop ? $t('deepseek.unpinWindow') : $t('deepseek.pinWindow') }}</span>
        </button>

        <button
          class="toolbar-action-btn"
          :class="{ spinning: isReloading }"
          :title="$t('deepseek.reloadSession')"
          @click="handleReload"
        >
          <RefreshCw :size="14" />
          <span>{{ $t('deepseek.reloadSession') }}</span>
        </button>

        <button class="toolbar-action-btn" :title="$t('deepseek.openInBrowser')" @click="handleOpenInExternalBrowser">
          <ExternalLink :size="14" />
          <span>{{ $t('deepseek.openInBrowser') }}</span>
        </button>

        <button class="toolbar-action-btn danger" :title="$t('deepseek.clearSession')" @click="handleClearSession">
          <Trash2 :size="14" />
          <span>{{ $t('deepseek.clearSession') }}</span>
        </button>
      </div>
    </section>

    <!-- 特性卡片展示网格 -->
    <section class="features-grid">
      <div class="feature-card">
        <div class="feature-icon-box accent-blue">
          <Zap :size="18" />
        </div>
        <div class="feature-info">
          <h3 class="feature-title">
            {{ $t('deepseek.featureZeroDelay') }}
          </h3>
          <p class="feature-desc">
            {{ $t('deepseek.featureZeroDelayDesc') }}
          </p>
        </div>
      </div>

      <div class="feature-card">
        <div class="feature-icon-box accent-green">
          <ShieldCheck :size="18" />
        </div>
        <div class="feature-info">
          <h3 class="feature-title">
            {{ $t('deepseek.featurePersistence') }}
          </h3>
          <p class="feature-desc">
            {{ $t('deepseek.featurePersistenceDesc') }}
          </p>
        </div>
      </div>

      <div class="feature-card">
        <div class="feature-icon-box accent-purple">
          <Sparkles :size="18" />
        </div>
        <div class="feature-info">
          <h3 class="feature-title">
            {{ $t('deepseek.featureDualModel') }}
          </h3>
          <p class="feature-desc">
            {{ $t('deepseek.featureDualModelDesc') }}
          </p>
        </div>
      </div>
    </section>

    <!-- 设置与偏好选项 -->
    <section class="preferences-panel">
      <h3 class="preferences-title">
        {{ $t('deepseek.settingsTitle') }}
      </h3>
      <div class="pref-row" @click="handleToggleAutoSummon">
        <div class="pref-info">
          <span class="pref-label">{{ $t('deepseek.autoSummon') }}</span>
          <span class="pref-hint">{{ $t('deepseek.autoSummonDesc') }}</span>
        </div>
        <button
          class="switch-btn"
          :class="{ active: settings.autoSummon }"
          type="button"
          role="switch"
          :aria-checked="settings.autoSummon"
        >
          <span class="switch-thumb" />
        </button>
      </div>

      <div class="pref-row" @click="handleTogglePin">
        <div class="pref-info">
          <span class="pref-label">{{ $t('deepseek.defaultAlwaysOnTop') }}</span>
          <span class="pref-hint">{{ $t('deepseek.defaultAlwaysOnTopDesc') }}</span>
        </div>
        <button
          class="switch-btn"
          :class="{ active: settings.alwaysOnTop }"
          type="button"
          role="switch"
          :aria-checked="settings.alwaysOnTop"
        >
          <span class="switch-thumb" />
        </button>
      </div>
    </section>

    <!-- 底部小贴士 -->
    <footer class="deepseek-footer">
      <p class="shortcut-tip">
        {{ $t('deepseek.shortcutTip') }}
      </p>
    </footer>

    <!-- 操作提示浮层反馈 -->
    <transition name="toast-fade">
      <div v-if="isActionFeedback" class="action-toast">
        <Check :size="14" />
        <span>{{ feedbackText }}</span>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.deepseek-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  padding: 16px 20px;
  box-sizing: border-box;
  overflow-y: auto;
  user-select: none;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  gap: 16px;
}

/* 顶部品牌区域 */
.deepseek-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--color-border-light);
}

.brand-badge {
  display: flex;
  align-items: center;
  gap: 14px;
}

.brand-avatar {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.16) 0%, rgba(37, 99, 235, 0.04) 100%);
  border: 1px solid rgba(59, 130, 246, 0.24);
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-icon {
  color: var(--color-accent);
}

.status-indicator {
  position: absolute;
  bottom: -2px;
  right: -2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--color-text-tertiary);
  border: 2px solid var(--color-bg-primary);
  transition: all 0.2s ease;
}

.status-indicator.active {
  background: #10b981;
  box-shadow: 0 0 8px rgba(16, 185, 129, 0.6);
}

.brand-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-title {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.version-tag {
  font-size: 10px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}

.brand-desc {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.header-status-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  font-size: 12px;
  color: var(--color-text-secondary);
}

.header-status-pill.active {
  background: rgba(16, 185, 129, 0.08);
  border-color: rgba(16, 185, 129, 0.28);
  color: #10b981;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

/* 主操作卡片 */
.hero-action-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: 14px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hero-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.hero-text-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hero-heading {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.hero-subheading {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.primary-launch-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 18px;
  border-radius: 10px;
  border: none;
  background: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--color-accent) 30%, transparent);
}

.primary-launch-btn:hover {
  filter: brightness(1.08);
  transform: translateY(-1px);
}

.primary-launch-btn:active {
  transform: translateY(0);
}

.enter-badge {
  font-size: 10px;
  opacity: 0.8;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.2);
}

/* 快速控制工具栏 */
.hero-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border-light);
}

.toolbar-action-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 11.5px;
  cursor: pointer;
  transition: all 0.12s ease;
}

.toolbar-action-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.toolbar-action-btn.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.toolbar-action-btn.danger:hover {
  background: rgba(239, 68, 68, 0.1);
  border-color: rgba(239, 68, 68, 0.4);
  color: #ef4444;
}

.toolbar-action-btn.spinning :deep(svg) {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* 特性网格 */
.features-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.feature-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: 12px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.feature-icon-box {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.feature-icon-box.accent-blue {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
}

.feature-icon-box.accent-green {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}

.feature-icon-box.accent-purple {
  background: rgba(168, 85, 247, 0.12);
  color: #a855f7;
}

.feature-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.feature-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.feature-desc {
  margin: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
  line-height: 1.45;
}

/* 偏好设置面板 */
.preferences-panel {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: 12px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.preferences-title {
  margin: 0 0 4px 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 0;
  cursor: pointer;
}

.pref-row:not(:last-child) {
  border-bottom: 1px solid var(--color-border-light);
}

.pref-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pref-label {
  font-size: 13px;
  font-weight: 500;
}

.pref-hint {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

/* 偏好开关 Switch */
.switch-btn {
  width: 38px;
  height: 22px;
  border-radius: 12px;
  border: none;
  background: var(--color-bg-tertiary);
  position: relative;
  cursor: pointer;
  transition: background 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  padding: 2px;
}

.switch-btn.active {
  background: var(--color-accent);
}

.switch-thumb {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.switch-btn.active .switch-thumb {
  transform: translateX(16px);
}

/* 底部小贴士 */
.deepseek-footer {
  margin-top: auto;
  padding-top: 4px;
}

.shortcut-tip {
  margin: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
  text-align: center;
}

/* Toast 反馈浮层 */
.action-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 20px;
  background: rgba(0, 0, 0, 0.85);
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
  z-index: 1000;
  pointer-events: none;
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: all 0.2s ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
