<!-- @author ixxxxoooo -->
<!-- 设置页面 — 分类丰富、样式规范 -->
<script setup lang="ts">
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import {
  ArrowLeft,
  Bot,
  Download,
  ExternalLink,
  Info,
  Keyboard,
  Palette,
  Pin,
  PinOff,
  Puzzle,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-vue-next';
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import AboutSettingsSection from '@/components/settings/sections/AboutSettingsSection.vue';
import AiSettingsSection from '@/components/settings/sections/AiSettingsSection.vue';
import AppearanceSettingsSection from '@/components/settings/sections/AppearanceSettingsSection.vue';
import GeneralSettingsSection from '@/components/settings/sections/GeneralSettingsSection.vue';
import MarketSettingsSection from '@/components/settings/sections/MarketSettingsSection.vue';
import PluginsSettingsSection from '@/components/settings/sections/PluginsSettingsSection.vue';
import SearchSettingsSection from '@/components/settings/sections/SearchSettingsSection.vue';
import ShortcutsSettingsSection from '@/components/settings/sections/ShortcutsSettingsSection.vue';
import SuperPanelSettingsSection from '@/components/settings/sections/SuperPanelSettingsSection.vue';
import { formatShortcut, useKeyboard } from '@/composables/useKeyboard';
import { hideWindow } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();

/** 当前选中的设置分类（支持通过 ?tab=super-panel 直达） */
const activeSection = ref(typeof route.query.tab === 'string' && route.query.tab ? route.query.tab : 'general');

watch(
  () => route.query.tab,
  (newTab) => {
    if (newTab && typeof newTab === 'string') {
      activeSection.value = newTab;
    }
  },
);

/** 设置分类列表 — 更丰富的分组 */
const sections = computed(() => [
  { id: 'general', label: t('settings.sections.general'), icon: Settings },
  { id: 'super-panel', label: t('settings.sections.superPanel'), icon: Sparkles },
  { id: 'appearance', label: t('settings.sections.appearance'), icon: Palette },
  { id: 'search', label: t('settings.sections.search'), icon: Search },
  { id: 'shortcuts', label: t('settings.sections.shortcuts'), icon: Keyboard },
  { id: 'ai', label: t('settings.sections.ai'), icon: Bot },
  { id: 'plugins', label: t('settings.sections.plugins'), icon: Puzzle },
  { id: 'market', label: t('settings.sections.market'), icon: Download },
  { id: 'about', label: t('settings.sections.about'), icon: Info },
]);

/** 是否为设置分离独立窗口 */
const isStandalone = ref(false);
/** 分离窗是否置顶 */
const isPinned = ref(false);
let isOpeningDetach = false;

/** 返回 Launcher（仅主窗口有效；独立窗用关闭按钮） */
function goBack() {
  if (!isStandalone.value) {
    router.push('/');
  }
}

/** 关闭设置独立窗口（与插件分离窗一致：destroy） */
async function closeWindow() {
  try {
    const win = getCurrentWebviewWindow();
    await win.destroy();
  }
  catch (e: unknown) {
    logger.debug('settings', '关闭设置独立窗口失败', e);
  }
}

/** 切换钉住状态（always on top） */
async function togglePin() {
  try {
    const win = getCurrentWebviewWindow();
    isPinned.value = !isPinned.value;
    await win.setAlwaysOnTop(isPinned.value);
  }
  catch (e: unknown) {
    logger.debug('settings', '切换置顶状态失败', e);
  }
}

/**
 * 将设置页分离为独立窗口（对齐插件分离交互）
 * 1. 在主窗旁创建独立设置窗
 * 2. 主窗回首页并隐藏，下次唤醒直接显示 launcher
 */
async function detachSettingsWindow() {
  if (isStandalone.value || isOpeningDetach)
    return;
  isOpeningDetach = true;
  try {
    const label = `settings-${Date.now()}`;
    const tab = activeSection.value;
    const settingsUrl = `/#/settings?tab=${encodeURIComponent(tab)}&standalone=1`;

    const mainWin = getCurrentWebviewWindow();
    const scaleFactor = await mainWin.scaleFactor();
    const mainPos = await mainWin.outerPosition();
    const mainSize = await mainWin.outerSize();
    const logicalW = Math.round(mainSize.width / scaleFactor);
    const logicalH = Math.round(mainSize.height / scaleFactor);
    const logicalX = Math.round(mainPos.x / scaleFactor);
    const logicalY = Math.round(mainPos.y / scaleFactor);

    const win = new WebviewWindow(label, {
      url: settingsUrl,
      title: t('settings.title'),
      width: Math.max(720, logicalW),
      height: Math.max(520, logicalH),
      minWidth: 640,
      minHeight: 420,
      resizable: true,
      x: logicalX + 12,
      y: logicalY - 12,
      decorations: false,
      transparent: true,
      shadow: true,
      visible: true,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 16,
        state: EffectState.Active,
      },
    });
    win.once('tauri://created', () => {
      logger.info('settings', `独立窗口已创建: ${label}`);
    });
    win.once('tauri://error', (err) => {
      logger.error('settings', '设置分离窗口创建失败', err);
    });

    // 与插件分离一致：主窗先回到首页再隐藏
    await router.replace('/');
    await hideWindow();
  }
  catch (e) {
    logger.error('settings', '分离设置窗口失败', e);
  }
  finally {
    isOpeningDetach = false;
  }
}

/** Esc：主窗返回；独立窗关闭。⌘W 独立窗关闭。⌘D 分离设置窗 */
useKeyboard([
  {
    key: 'Escape',
    handler: () => {
      if (isStandalone.value) {
        void closeWindow();
      }
      else {
        goBack();
      }
    },
    fireInInput: true,
  },
  {
    key: 'w',
    meta: true,
    handler: (e) => {
      if (isStandalone.value) {
        e?.preventDefault?.();
        void closeWindow();
      }
    },
    fireInInput: true,
  },
  {
    key: 'd',
    meta: true,
    handler: () => {
      if (!isStandalone.value)
        void detachSettingsWindow();
    },
    fireInInput: true,
  },
]);

onMounted(async () => {
  try {
    const win = getCurrentWebviewWindow();
    isStandalone.value = Boolean(win.label && win.label !== 'launcher') || route.query.standalone === '1';
    if (isStandalone.value) {
      try {
        isPinned.value = await win.isAlwaysOnTop();
      }
      catch (e) {
        logger.warn('settings', '获取置顶状态失败', e);
      }
    }
  }
  catch (e: unknown) {
    logger.debug('settings', '检测独立窗口状态失败', e);
    isStandalone.value = route.query.standalone === '1';
  }

  await Promise.all([settingsStore.loadSettings(), pluginsStore.loadPlugins()]);
});
</script>

<template>
  <div class="settings-view">
    <!-- 顶栏：独立窗隐藏返回、显示置顶/关闭（对齐插件分离） -->
    <header class="settings-header" data-tauri-drag-region>
      <button v-if="!isStandalone" class="back-btn" :title="$t('common.back')" @click="goBack">
        <ArrowLeft :size="16" />
      </button>
      <h1 class="settings-title" data-tauri-drag-region>
        {{ $t('settings.title') }}
      </h1>
      <div class="header-actions">
        <button
          v-if="isStandalone"
          class="detach-btn"
          :class="{ active: isPinned }"
          :title="isPinned ? $t('settings.unpinWindow') : $t('settings.pinWindow')"
          @click="togglePin"
        >
          <PinOff v-if="isPinned" :size="15" />
          <Pin v-else :size="15" />
        </button>
        <button
          v-if="!isStandalone"
          class="detach-btn"
          :title="$t('settings.detachWindow', { shortcut: formatShortcut('meta+d') })"
          @click="detachSettingsWindow"
        >
          <ExternalLink :size="15" />
        </button>
        <button
          v-if="isStandalone"
          class="detach-btn close-btn"
          :title="$t('settings.closeWindow')"
          @click="closeWindow"
        >
          <X :size="15" />
        </button>
      </div>
    </header>

    <div class="settings-body">
      <!-- 左侧导航 -->
      <nav class="settings-nav">
        <button
          v-for="section in sections"
          :key="section.id"
          class="nav-item"
          :class="[{ active: activeSection === section.id }]"
          @click="activeSection = section.id"
        >
          <component :is="section.icon" :size="16" class="nav-icon" />
          <span class="nav-label">{{ section.label }}</span>
        </button>
      </nav>

      <!-- 右侧内容 -->
      <main class="settings-content">
        <GeneralSettingsSection v-if="activeSection === 'general'" />
        <AppearanceSettingsSection v-if="activeSection === 'appearance'" />
        <SearchSettingsSection v-if="activeSection === 'search'" />
        <ShortcutsSettingsSection v-if="activeSection === 'shortcuts'" />
        <SuperPanelSettingsSection v-if="activeSection === 'super-panel'" />
        <AiSettingsSection v-if="activeSection === 'ai'" />
        <PluginsSettingsSection v-if="activeSection === 'plugins'" />
        <MarketSettingsSection v-if="activeSection === 'market'" />
        <AboutSettingsSection v-if="activeSection === 'about'" />
      </main>
    </div>
  </div>
</template>

<style scoped>
.settings-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* ─── 顶栏：与侧栏同层材质，发丝分隔 ─── */
.settings-header {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  padding: var(--space-5) var(--space-8);
  border-bottom: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}

.settings-header button {
  -webkit-app-region: no-drag;
}

.back-btn,
.detach-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  border-radius: var(--radius-md);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-emphasized);
  -webkit-app-region: no-drag;
}

.back-btn:active,
.detach-btn:active {
  transform: scale(0.92);
}

.back-btn {
  color: var(--color-accent);
}

.back-btn:hover {
  background: var(--color-accent-soft);
}

.settings-title {
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-tight);
  user-select: none;
  flex: 1;
}

.detach-btn {
  color: var(--color-text-tertiary);
}

.detach-btn:hover {
  background: var(--color-fill-active);
  color: var(--color-text-primary);
}

.detach-btn.active {
  color: var(--color-accent);
  background: var(--color-accent-soft);
}

.detach-btn.close-btn:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
  margin-left: auto;
  -webkit-app-region: no-drag;
}

/* ─── 布局 ─── */
.settings-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

/* ─── 左侧导航：Source List 风格，选中为柔和强调底 ─── */
.settings-nav {
  width: 164px;
  padding: var(--space-6) var(--space-4);
  border-right: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex-shrink: 0;
  overflow-y: auto;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-5);
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-base);
  letter-spacing: var(--tracking-tight);
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.nav-item:hover {
  background: var(--color-fill-hover);
  color: var(--color-text-primary);
}

.nav-item.active {
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-weight: var(--weight-medium);
}

.nav-icon {
  flex-shrink: 0;
}

/* ─── 右侧内容 ─── */
.settings-content {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-10) var(--space-12);
}
</style>
