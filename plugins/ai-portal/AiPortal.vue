<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { AiPortalSettings, AiProviderId } from './types';
import { Check, ExternalLink, Pin, PinOff, RefreshCw, Settings, Sparkles, Trash2 } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { hideWindow } from '@/services/tauri';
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
    console.error('[ai-portal] 唤起窗口失败:', providerId, e);
  }
  try {
    await router?.replace('/');
    await hideWindow();
  }
  catch {
    // 忽略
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
    console.error('[ai-portal] 打开失败:', e);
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
    console.error('[ai-portal] 刷新失败:', e);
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
    console.error('[ai-portal] 外部浏览器打开失败:', e);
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
    console.error('[ai-portal] 清理会话失败:', e);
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
            {{ activeMap[provider.id] ? $t('aiPortal.focusWindow') : $t('aiPortal.openWindow') }}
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
.ai-portal-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  padding: 16px 18px;
  box-sizing: border-box;
  overflow-y: auto;
  user-select: none;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  gap: 14px;
}

.portal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--color-border-light);
  gap: 12px;
}

.brand-badge {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brand-avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent);
  border: 1px solid color-mix(in srgb, var(--color-accent) 28%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.brand-icon {
  color: var(--color-accent);
}

.brand-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-title {
  margin: 0;
  font-size: 17px;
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

.header-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.provider-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.provider-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition:
    opacity 0.15s ease,
    border-color 0.15s ease;
}

.provider-card.disabled {
  opacity: 0.55;
}

.provider-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.provider-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.provider-logo {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  object-fit: contain;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.provider-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.provider-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.provider-name {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.live-pill {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-tertiary);
}

.live-pill.active {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}

.provider-url {
  margin: 0;
  font-size: 10.5px;
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: text;
}

.provider-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.action-primary {
  flex: 1;
  height: 28px;
  border-radius: 8px;
  border: none;
  background: var(--provider-accent, var(--color-accent));
  color: #fff;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  transition:
    filter 0.12s ease,
    opacity 0.12s ease;
}

.action-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.action-primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.action-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.12s ease;
}

.action-icon:hover:not(:disabled) {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}

.action-icon:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.action-icon.danger:hover:not(:disabled) {
  color: #ef4444;
  border-color: rgba(239, 68, 68, 0.35);
  background: rgba(239, 68, 68, 0.08);
}

.action-icon.spinning :deep(svg) {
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

.enable-switch {
  width: 34px;
  height: 20px;
  border-radius: 12px;
  border: none;
  background: var(--color-bg-tertiary);
  position: relative;
  cursor: pointer;
  padding: 2px;
  flex-shrink: 0;
  transition: background 0.2s ease;
}

.enable-switch.active {
  background: var(--provider-accent, var(--color-accent));
}

.enable-thumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform 0.2s ease;
}

.enable-switch.active .enable-thumb {
  transform: translateX(14px);
}

.preferences-panel {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.preferences-title {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  padding: 4px 0;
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

.switch-btn {
  width: 38px;
  height: 22px;
  border-radius: 12px;
  border: none;
  background: var(--color-bg-tertiary);
  position: relative;
  cursor: pointer;
  transition: background 0.2s ease;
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
  transition: transform 0.2s ease;
}

.switch-btn.active .switch-thumb {
  transform: translateX(16px);
}

.switch-icon {
  display: none;
}

.portal-footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.shortcut-tip {
  margin: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
  text-align: center;
}

.shortcut-tip.muted {
  opacity: 0.8;
}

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

@media (max-width: 560px) {
  .provider-grid {
    grid-template-columns: 1fr;
  }
}
</style>
