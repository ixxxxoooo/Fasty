<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { AiPortalSettings, AiProviderId } from './types';
import { AppWindow, Check, ExternalLink, Pin, PinOff, RefreshCw, Settings, Sparkles, Trash2 } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { hideWindow } from '@/services/tauri';
import { logger } from '@/utils/logger';
import {
  checkAllWindowsActive,
  clearProviderSession,
  ensureWindowSizeListener,
  focusProviderWindow,
  loadSettings,
  openProviderWindow,
  reloadProviderSession,
  saveSettings,
  setProviderAlwaysOnTop,
} from './aiPortalUtils';
import { AI_PROVIDERS, DEFAULT_SETTINGS, getProvider, isProviderId, PROVIDER_LOGO_URL } from './providers';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const settings = ref<AiPortalSettings>({
  ...DEFAULT_SETTINGS,
  enabledProviders: { ...DEFAULT_SETTINGS.enabledProviders },
  windowSizes: {},
});
const activeMap = ref<Record<AiProviderId, boolean>>({
  deepseek: false,
  chatgpt: false,
  gemini: false,
  doubao: false,
  kimi: false,
  glm: false,
});
const isActionFeedback = ref(false);
const feedbackText = ref('');
const reloadingId = ref<AiProviderId | null>(null);
let pollTimer: ReturnType<typeof setInterval> | null = null;

/** 路由中的命令码：settings / 各 provider id / 空（默认进设置） */
const commandCode = computed(() => {
  const cmd = route?.query?.command;
  return typeof cmd === 'string' ? cmd : '';
});

/** 是否应直接唤起某个 Provider 窗口 */
const launchProviderId = computed<AiProviderId | null>(() => {
  const cmd = commandCode.value;
  if (cmd && isProviderId(cmd))
    return cmd;
  return null;
});

/** 设置页展示的 Provider 列表（仅启用项） */
const visibleProviders = computed(() => {
  return AI_PROVIDERS.filter(p => settings.value.enabledProviders[p.id] !== false);
});

async function refreshActiveStatus() {
  activeMap.value = await checkAllWindowsActive();
}

/** 唤起指定 Provider 并隐藏启动器 */
async function launchProviderAndHide(providerId: AiProviderId) {
  try {
    await openProviderWindow(providerId, settings.value);
    activeMap.value = { ...activeMap.value, [providerId]: true };
  }
  catch (e) {
    logger.error('ai-portal', '唤起窗口失败', providerId, e);
  }
  try {
    await router?.replace('/');
    await hideWindow();
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '隐藏启动器失败', e);
  }
}

/** 设置页内：打开并聚焦某 Provider */
async function handleOpenProvider(providerId: AiProviderId) {
  try {
    const active = activeMap.value[providerId];
    if (active) {
      await focusProviderWindow(providerId);
    }
    else {
      await openProviderWindow(providerId, settings.value);
    }
    activeMap.value = { ...activeMap.value, [providerId]: true };
    showFeedback(t('aiPortal.openedProvider', { name: getProvider(providerId)?.name || providerId }));
    await router?.replace('/');
    await hideWindow();
  }
  catch (e) {
    logger.error('ai-portal', '打开失败', e);
  }
}

async function handleReload(providerId: AiProviderId) {
  if (reloadingId.value)
    return;
  reloadingId.value = providerId;
  try {
    await reloadProviderSession(providerId);
    showFeedback(t('aiPortal.reloading'));
  }
  catch (e) {
    logger.error('ai-portal', '刷新失败', e);
  }
  finally {
    setTimeout(() => {
      reloadingId.value = null;
    }, 800);
  }
}

async function handleTogglePin() {
  const nextPin = !settings.value.alwaysOnTop;
  settings.value.alwaysOnTop = nextPin;
  await saveSettings(settings.value);
  // 同步已打开窗口的置顶状态
  for (const p of AI_PROVIDERS) {
    if (activeMap.value[p.id]) {
      await setProviderAlwaysOnTop(p.id, nextPin);
    }
  }
  showFeedback(nextPin ? t('aiPortal.pinWindow') : t('aiPortal.unpinWindow'));
}

async function handleOpenExternal(providerId: AiProviderId) {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.shellOpenUrl(provider.url);
    showFeedback(t('aiPortal.openedInBrowser'));
  }
  catch (e) {
    logger.error('ai-portal', '外部浏览器打开失败', e);
    window.open(provider.url, '_blank');
  }
}

async function handleClearSession(providerId: AiProviderId) {
  const name = getProvider(providerId)?.name || providerId;
  if (!window.confirm(t('aiPortal.clearConfirm', { name }))) {
    return;
  }
  try {
    await clearProviderSession(providerId);
    showFeedback(t('aiPortal.clearedSuccess'));
  }
  catch (e) {
    logger.error('ai-portal', '清理会话失败', e);
  }
}

async function handleToggleEnabled(providerId: AiProviderId) {
  settings.value.enabledProviders[providerId] = !settings.value.enabledProviders[providerId];
  await saveSettings(settings.value);
}

function showFeedback(msg: string) {
  feedbackText.value = msg;
  isActionFeedback.value = true;
  setTimeout(() => {
    isActionFeedback.value = false;
  }, 1800);
}

onMounted(async () => {
  settings.value = await loadSettings();
  await ensureWindowSizeListener();
  await refreshActiveStatus();

  // 模型命令：直接唤起对应独立窗口；其余（含 settings / 空）进入聚合设置页
  if (launchProviderId.value) {
    await launchProviderAndHide(launchProviderId.value);
    return;
  }

  pollTimer = setInterval(() => {
    void refreshActiveStatus();
  }, 2000);
});

onUnmounted(() => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});
</script>

<template>
  <div class="ai-portal-container">
    <header class="portal-header">
      <div class="brand-badge">
        <div class="brand-avatar">
          <Sparkles :size="24" class="brand-icon" />
        </div>
        <div class="brand-info">
          <div class="title-row">
            <h1 class="brand-title">
              {{ $t('aiPortal.title') }}
            </h1>
            <span class="version-tag">AI Hub</span>
          </div>
          <p class="brand-desc">
            {{ $t('aiPortal.subtitle') }}
          </p>
        </div>
      </div>
      <div class="header-meta">
        <Settings :size="14" />
        <span>{{ $t('aiPortal.hubHint') }}</span>
      </div>
    </header>

    <!-- Provider 卡片网格 -->
    <section class="provider-grid">
      <article
        v-for="provider in AI_PROVIDERS"
        :key="provider.id"
        class="provider-card"
        :class="{ disabled: settings.enabledProviders[provider.id] === false }"
        :style="{ '--provider-accent': provider.accent }"
      >
        <div class="provider-top">
          <div class="provider-identity">
            <img class="provider-logo" :src="PROVIDER_LOGO_URL[provider.id]" :alt="provider.name" draggable="false">
            <div class="provider-text">
              <div class="provider-name-row">
                <h2 class="provider-name">
                  {{ provider.name }}
                </h2>
                <span class="live-pill" :class="{ active: activeMap[provider.id] }">
                  {{ activeMap[provider.id] ? $t('aiPortal.statusActive') : $t('aiPortal.statusReady') }}
                </span>
              </div>
              <p class="provider-url">
                {{ provider.url.replace(/^https?:\/\//, '') }}
              </p>
            </div>
          </div>
          <button
            class="enable-switch"
            :class="{ active: settings.enabledProviders[provider.id] !== false }"
            type="button"
            role="switch"
            :aria-checked="settings.enabledProviders[provider.id] !== false"
            :title="$t('aiPortal.toggleEnabled')"
            @click="handleToggleEnabled(provider.id)"
          >
            <span class="enable-thumb" />
          </button>
        </div>

        <div class="provider-actions">
          <button
            class="action-primary"
            :disabled="settings.enabledProviders[provider.id] === false"
            @click="handleOpenProvider(provider.id)"
          >
            <AppWindow :size="13" />
            <span>{{ activeMap[provider.id] ? $t('aiPortal.focusWindow') : $t('aiPortal.openWindow') }}</span>
          </button>
          <button
            class="action-icon"
            :class="{ spinning: reloadingId === provider.id }"
            :title="$t('aiPortal.reloadSession')"
            :disabled="!activeMap[provider.id]"
            @click="handleReload(provider.id)"
          >
            <RefreshCw :size="13" />
          </button>
          <button class="action-icon" :title="$t('aiPortal.openInBrowser')" @click="handleOpenExternal(provider.id)">
            <ExternalLink :size="13" />
          </button>
          <button
            class="action-icon danger"
            :title="$t('aiPortal.clearSession')"
            @click="handleClearSession(provider.id)"
          >
            <Trash2 :size="13" />
          </button>
        </div>
      </article>
    </section>

    <!-- 全局偏好 -->
    <section class="preferences-panel">
      <h3 class="preferences-title">
        {{ $t('aiPortal.settingsTitle') }}
      </h3>
      <div class="pref-row" @click="handleTogglePin">
        <div class="pref-info">
          <span class="pref-label">{{ $t('aiPortal.defaultAlwaysOnTop') }}</span>
          <span class="pref-hint">{{ $t('aiPortal.defaultAlwaysOnTopDesc') }}</span>
        </div>
        <button
          class="switch-btn"
          :class="{ active: settings.alwaysOnTop }"
          type="button"
          role="switch"
          :aria-checked="settings.alwaysOnTop"
        >
          <span v-if="settings.alwaysOnTop" class="switch-icon">
            <PinOff :size="10" />
          </span>
          <span v-else class="switch-icon muted">
            <Pin :size="10" />
          </span>
          <span class="switch-thumb" />
        </button>
      </div>
    </section>

    <footer class="portal-footer">
      <p class="shortcut-tip">
        {{ $t('aiPortal.shortcutTip') }}
      </p>
      <p v-if="visibleProviders.length < AI_PROVIDERS.length" class="shortcut-tip muted">
        {{ $t('aiPortal.disabledHint', { count: AI_PROVIDERS.length - visibleProviders.length }) }}
      </p>
    </footer>

    <transition name="toast-fade">
      <div v-if="isActionFeedback" class="action-toast">
        <Check :size="14" />
        <span>{{ feedbackText }}</span>
      </div>
    </transition>
  </div>
</template>

<style scoped>
@import './AiPortal.css';
</style>
