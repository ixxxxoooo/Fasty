<!-- @author ixxxxoooo -->
<!-- 插件页面容器 — 根据插件 ID 动态加载对应组件，支持独立窗口 + 钉住 -->
<script setup lang="ts">
import { ArrowLeft, ExternalLink, MoreVertical, Pin, PinOff, Search, X } from 'lucide-vue-next';
import { computed, provide, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import PluginIcon from '@/components/common/PluginIcon.vue';
import PluginAboutDialog from '@/components/plugin/PluginAboutDialog.vue';
import PluginContextMenu from '@/components/plugin/PluginContextMenu.vue';
import PluginErrorBoundary from '@/components/plugin/PluginErrorBoundary.vue';
import { useKeyboard } from '@/composables/useKeyboard';
import { usePluginRuntimeSettings } from '@/composables/usePluginRuntimeSettings';
import { usePluginsStore } from '@/stores/plugins';
import { resolvePluginIconName } from '@/views/super-panel/superPanelDockUtils';
import { useExternalPluginLoader } from './composables/useExternalPluginLoader';
import { usePluginDetachWindow } from './composables/usePluginDetachWindow';
import { usePluginLifecycle } from './composables/usePluginLifecycle';
import { usePluginMenu } from './composables/usePluginMenu';
import { usePluginSubInput } from './composables/usePluginSubInput';
import { usePluginViewContext } from './composables/usePluginViewContext';
import { usePluginViewData } from './composables/usePluginViewData';
import { usePluginWindowActions } from './composables/usePluginWindowActions';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const pluginsStore = usePluginsStore();

const { pluginId, isStandalone, currentPlugin, detachCfg, hideChrome, compactChrome, pluginName, pluginComponent }
  = usePluginViewContext(route, pluginsStore);

/** 标题栏插件图标名与副标题（对应原型插件头：图标 + 标题 + 描述） */
const headerIcon = computed(() => resolvePluginIconName(pluginsStore.plugins, pluginId.value));
const headerDesc = computed(() => currentPlugin.value?.description ?? '');

const {
  pluginData,
  handledEnterText,
  enterText,
  applyEnterTextToPluginData,
  buildPluginEnterPayload,
  setupEnterTextWatcher,
} = usePluginViewData(route, pluginId);

const {
  subInputVisible,
  subInputValue,
  subInputPlaceholder,
  subInputRef,
  viewReady,
  setupSubInputListeners,
  setupSubInputValueWatch,
  cleanupSubInputListeners,
  resetSubInputUi,
} = usePluginSubInput(t, () => pluginId.value);

const {
  isExternalPlugin,
  externalPluginHtml,
  externalPluginError,
  pluginIframeRef,
  loadExternalPlugin,
  onIframeLoad,
  hasBridge,
  resetBridge,
  cleanupBridge,
} = useExternalPluginLoader({
  pluginId,
  currentPlugin,
  buildPluginEnterPayload,
  enterText,
  handledEnterText,
});

setupEnterTextWatcher({
  isExternalPlugin,
  pluginIframeRef,
  loadExternalPlugin,
  hasBridge,
  resetBridge,
  externalPluginHtml,
});

const rtSettings = usePluginRuntimeSettings(pluginId);

const { isPinned, goBack, closeWindow, togglePin, exitToBackground, stopRunning } = usePluginWindowActions({
  pluginId,
  pluginData,
  isStandalone,
  router,
  rtSettings,
});

const { isOpeningWindow, detachTitle, detachToNewWindow } = usePluginDetachWindow({
  pluginId,
  pluginName,
  pluginData,
  router,
  pluginsStore,
  t,
});

const { menuBtnRef, menuVisible, aboutVisible, menuItems, toggleMenu, onMenuSelect } = usePluginMenu({
  isStandalone,
  rtSettings,
  t,
  detachToNewWindow,
  exitToBackground,
  stopRunning,
});

/**
 * 标题栏扩展区域内容 —— 插件通过 inject('headerExtraRef') 注入自定义内容
 * 用于把搜索框等组件放到标题栏中，节省空间
 */
const headerExtraRef = ref<HTMLElement | null>(null);
provide('headerExtraRef', headerExtraRef);

usePluginLifecycle({
  route,
  router,
  pluginsStore,
  pluginId,
  detachCfg,
  isStandalone,
  isPinned,
  pluginData,
  handledEnterText,
  viewReady,
  isExternalPlugin,
  externalPluginHtml,
  applyEnterTextToPluginData,
  buildPluginEnterPayload,
  setupSubInputListeners,
  resetSubInputUi,
  cleanupSubInputListeners,
  loadExternalPlugin,
  resetBridge,
  cleanupBridge,
  detachToNewWindow,
  rtSettings,
});

setupSubInputValueWatch();

/** ESC 返回/关闭，Cmd+W 独立窗口关闭，Cmd+D 独立窗口 */
useKeyboard([
  {
    key: 'Escape',
    handler: (e) => {
      // 编辑器内 ESC 交给 CodeMirror 处理（关闭搜索等）
      const target = e.target as HTMLElement;
      if (target.closest('.cm-editor'))
        return;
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
      if (!isStandalone.value) {
        void detachToNewWindow();
      }
    },
    fireInInput: true,
  },
]);
</script>

<template>
  <div
    class="plugin-view"
    :class="[
      {
        'is-standalone': isStandalone,
        'chrome-compact': compactChrome,
        'chrome-none': hideChrome,
      },
    ]"
  >
    <header v-if="!hideChrome" class="plugin-header" data-tauri-drag-region>
      <!-- 主窗口：返回按钮 -->
      <button v-if="!isStandalone" class="header-btn" :title="$t('pluginView.back')" @click="goBack">
        <ArrowLeft :size="16" />
      </button>

      <PluginIcon v-if="!compactChrome" :icon="headerIcon" :plugin-id="pluginId" :size="24" class="header-icon" />
      <h1 class="plugin-title" data-tauri-drag-region>
        {{ pluginName }}
      </h1>
      <span v-if="headerDesc && !compactChrome && !subInputVisible" class="plugin-desc" data-tauri-drag-region>
        {{ headerDesc }}
      </span>

      <!-- 标题栏扩展区域：子输入框 + 自定义 Teleport 内容 -->
      <div class="header-extra-container">
        <div v-if="subInputVisible" class="sub-input-wrap">
          <Search :size="13" class="sub-input-icon" />
          <input
            ref="subInputRef"
            v-model="subInputValue"
            type="text"
            class="sub-input"
            :placeholder="subInputPlaceholder"
          >
          <button v-if="subInputValue" class="sub-input-clear" @click="subInputValue = ''">
            <X :size="12" />
          </button>
        </div>

        <div
          id="plugin-header-extra"
          ref="headerExtraRef"
          class="header-extra"
          :class="{ 'header-extra-compact': subInputVisible }"
        />
      </div>

      <div class="header-actions">
        <button
          v-if="isStandalone"
          class="header-btn"
          :class="{ active: isPinned }"
          :title="isPinned ? $t('pluginView.unpinWindow') : $t('pluginView.pinWindow')"
          @click="togglePin"
        >
          <PinOff v-if="isPinned" :size="compactChrome ? 12 : 14" />
          <Pin v-else :size="compactChrome ? 12 : 14" />
        </button>

        <button
          v-if="!isStandalone"
          class="header-btn"
          :title="detachTitle"
          :disabled="isOpeningWindow"
          @click="detachToNewWindow"
        >
          <ExternalLink :size="14" />
        </button>

        <!-- 更多操作菜单按钮 -->
        <button ref="menuBtnRef" class="header-btn" :title="$t('pluginMenu.moreActions')" @click="toggleMenu">
          <MoreVertical :size="compactChrome ? 12 : 14" />
        </button>

        <button
          v-if="isStandalone"
          class="header-btn close-btn"
          :title="$t('pluginView.closeWindow')"
          @click="closeWindow"
        >
          <X :size="compactChrome ? 12 : 14" />
        </button>
      </div>

      <!-- 插件上下文菜单 -->
      <PluginContextMenu
        :visible="menuVisible"
        :items="menuItems"
        :anchor-el="menuBtnRef"
        @close="menuVisible = false"
        @select="onMenuSelect"
      />

      <!-- 插件关于弹窗 -->
      <PluginAboutDialog :visible="aboutVisible" :plugin="currentPlugin ?? null" @close="aboutVisible = false" />
    </header>

    <!-- chrome=none 时保留 Teleport 挂载点，供插件自绘顶栏 -->
    <div v-else id="plugin-header-extra" ref="headerExtraRef" class="chrome-none-slot" />

    <div class="plugin-content" :class="{ 'content-frameless': hideChrome }">
      <!-- 就绪前铺底，避免异步加载期间白闪 -->
      <div v-if="!viewReady" class="plugin-boot-placeholder" aria-hidden="true" />

      <!-- 内置插件：编译进应用的 Vue 组件（viewReady 门控，确保子输入框监听已就绪） -->
      <!-- key 含带入文本：同插件二次带入新文本时强制重挂，让 onMounted 重新读取 query -->
      <PluginErrorBoundary v-if="pluginComponent && viewReady" :key="`${pluginId}|${enterText}`">
        <component :is="pluginComponent" />
      </PluginErrorBoundary>

      <!-- 第三方外部插件：srcdoc + base，确保相对 CSS/JS 走 asset 协议 -->
      <iframe
        v-else-if="isExternalPlugin && externalPluginHtml && viewReady"
        ref="pluginIframeRef"
        :srcdoc="externalPluginHtml"
        class="plugin-iframe"
        sandbox="allow-scripts allow-popups allow-forms"
        @load="onIframeLoad"
      />

      <div v-else-if="isExternalPlugin && externalPluginError && viewReady" class="plugin-loading" role="alert">
        <p>{{ $t('pluginView.loadFailed') }}</p>
        <button class="back-link" @click="loadExternalPlugin">
          {{ $t('common.retry') }}
        </button>
      </div>

      <!-- 外部插件加载中 -->
      <div v-else-if="isExternalPlugin && !externalPluginHtml && viewReady" class="plugin-loading">
        <p>{{ $t('pluginView.loading', '加载中...') }}</p>
      </div>

      <!-- 未找到对应组件（仅监听就绪后判断，避免初始化瞬间误闪提示） -->
      <div v-else-if="viewReady" class="plugin-not-found">
        <p>{{ $t('pluginView.notFoundWithId', { id: pluginId }) }}</p>
        <button class="back-link" @click="goBack">
          {{ $t('pluginView.backToLauncher') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './PluginView.css';
</style>
