<!-- @author ixxxxoooo -->
<!-- 托盘信息面板：搜索 / 常用工具 / 最近复制 / 快捷开关（设置 > 外观 > 托盘样式 = 信息面板） -->
<script setup lang="ts">
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Clipboard, Moon, RefreshCw, Search, Settings } from 'lucide-vue-next';
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import PluginIcon from '@/components/common/PluginIcon.vue';
import { useAppUpdate } from '@/composables/useAppUpdate';
import { logger } from '@/utils/logger';
import { useTrayPanel } from './composables/useTrayPanel';
import { clipPreview, pluginAction } from './trayPanelUtils';
import './TrayPanel.css';

const { t } = useI18n();
const { query, hits, clips, tools, paused, isDark, pluginCount, sendAction, openHit, copyClip, refreshClips }
  = useTrayPanel(t);

const { state: updateState, hasUpdate } = useAppUpdate();

const searchInput = ref<HTMLInputElement | null>(null);
const cleanups: (() => void)[] = [];

/** Esc 收起面板 */
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    void getCurrentWindow().hide();
  }
}

/** 面板重新获得焦点：刷新最近复制并聚焦搜索框 */
async function onShown(focused: boolean): Promise<void> {
  if (!focused)
    return;
  query.value = '';
  await refreshClips();
  await nextTick();
  searchInput.value?.focus();
}

onMounted(async () => {
  document.addEventListener('keydown', onKeydown);
  cleanups.push(() => document.removeEventListener('keydown', onKeydown));
  try {
    const unlisten = await getCurrentWindow().onFocusChanged(({ payload }) => void onShown(payload));
    cleanups.push(unlisten);
  }
  catch (e: unknown) {
    logger.debug('tray-panel', '监听面板焦点失败（非 Tauri 环境可忽略）', e);
  }
  await onShown(true);
});

onUnmounted(() => {
  cleanups.forEach(fn => fn());
});
</script>

<template>
  <div class="tray-panel">
    <header class="tp-head">
      <img class="tp-logo" src="/fasty-logo.png" alt="Fasty">
      <div class="tp-title">
        <b>Fasty</b>
        <small>{{ paused ? t('trayPanel.paused') : t('trayPanel.running', { n: pluginCount }) }}</small>
      </div>
      <button class="tp-icon-btn" :title="t('trayPanel.settings')" @click="sendAction('settings')">
        <Settings :size="15" />
      </button>
    </header>

    <label class="tp-search">
      <Search :size="15" />
      <input
        ref="searchInput"
        v-model="query"
        type="text"
        autocomplete="off"
        :placeholder="t('trayPanel.searchPlaceholder')"
      >
    </label>

    <div v-if="query.trim()" class="tp-hits">
      <button v-for="item in hits" :key="item.id" class="tp-hit" @click="openHit(item)">
        <PluginIcon :icon="item.icon || 'puzzle'" :plugin-id="item.plugin_id || item.id" :size="28" />
        <span class="tp-hit-text">
          <b>{{ item.title }}</b>
          <small>{{ item.subtitle }}</small>
        </span>
      </button>
      <p v-if="!hits.length" class="tp-empty">
        {{ t('trayPanel.noResults') }}
      </p>
    </div>

    <template v-else>
      <div class="tp-tools">
        <button v-for="tool in tools" :key="tool.id" class="tp-tool" @click="sendAction(pluginAction(tool.id))">
          <PluginIcon :icon="tool.icon" :plugin-id="tool.id" :size="36" />
          <small>{{ tool.name }}</small>
        </button>
      </div>

      <h4 class="tp-sec">
        {{ t('trayPanel.recentCopy') }}
      </h4>
      <div class="tp-clips">
        <button v-for="entry in clips" :key="entry.id" class="tp-clip" @click="copyClip(entry)">
          <Clipboard :size="13" />
          <span>{{ clipPreview(entry.content) }}</span>
        </button>
        <p v-if="!clips.length" class="tp-empty">
          {{ t('trayPanel.noClips') }}
        </p>
      </div>

      <h4 class="tp-sec">
        {{ t('trayPanel.quickToggles') }}
      </h4>
      <div class="tp-rows">
        <div class="tp-row">
          <span class="tp-row-ic"><Clipboard :size="15" /></span>
          <div class="tp-row-text">
            <b>{{ t('trayPanel.pauseClipboard') }}</b>
            <small>{{ t('trayPanel.pauseClipboardDesc') }}</small>
          </div>
          <label class="toggle">
            <input type="checkbox" :checked="paused" @change="sendAction('pause-clipboard')">
            <span class="toggle-slider" />
          </label>
        </div>
        <div class="tp-row">
          <span class="tp-row-ic"><Moon :size="15" /></span>
          <div class="tp-row-text">
            <b>{{ t('trayPanel.darkMode') }}</b>
            <small>{{ t('trayPanel.darkModeDesc') }}</small>
          </div>
          <label class="toggle">
            <input type="checkbox" :checked="isDark" @change="sendAction('dark-mode')">
            <span class="toggle-slider" />
          </label>
        </div>
      </div>
    </template>

    <footer class="tp-foot">
      <button class="tp-text-btn" @click="sendAction('update')">
        <RefreshCw :size="13" />{{
          hasUpdate ? t('trayPanel.updateTo', { version: updateState.version ?? '' }) : t('trayPanel.checkUpdate')
        }}
      </button>
      <span class="tp-grow" />
      <button class="tp-text-btn danger" @click="sendAction('quit')">
        {{ t('trayPanel.quit') }}<kbd>⌘Q</kbd>
      </button>
    </footer>
  </div>
</template>
