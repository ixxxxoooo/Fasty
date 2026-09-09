<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { UnlistenFn } from '@tauri-apps/api/event';
import type { Component } from 'vue';
import type { FeatureCmd, PluginInfo } from '@/types';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ChevronDown, ChevronRight, FolderPlus, Puzzle, Trash2 } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatShortcut } from '@/composables/useKeyboard';
import { getPluginShortcuts, pickPluginDirectory } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';
import { getPluginIconComponent } from '@/utils/pluginIcons';

const { t } = useI18n();
const pluginsStore = usePluginsStore();

/** 展开的插件 ID */
const expandedPluginId = ref<string | null>(null);

/** 安装插件状态 */
const isInstalling = ref(false);
const installMessage = ref<string | null>(null);
const isDragOver = ref(false);

/** 已安装且 installed=true 的插件 */
const installedPlugins = computed(() => pluginsStore.plugins.filter(p => p.installed));

/** 卸载插件 */
async function handleUninstallPlugin(id: string) {
  try {
    await pluginsStore.removePlugin(id);
  }
  catch (e) {
    logger.error('settings', '卸载插件失败', e);
  }
}

/** 插件快捷键绑定（用于详情展示） */
interface ShortcutBinding {
  pluginId: string
  commandName: string
  shortcut: string
}
const shortcutBindings = ref<ShortcutBinding[]>([]);

async function loadPluginShortcutsForDisplay() {
  try {
    const list = await getPluginShortcuts();
    shortcutBindings.value = list
      .filter(item => item.shortcut)
      .map(item => ({
        pluginId: item.plugin_id,
        commandName: item.command_name,
        shortcut: item.shortcut,
      }));
  }
  catch (e) {
    logger.error('settings', '加载插件快捷键失败', e);
  }
}

/** 获取插件图标组件 */
function getPluginIcon(iconName: string): Component {
  return getPluginIconComponent(iconName);
}
/** 切换插件展开状态 */
function toggleExpand(id: string) {
  expandedPluginId.value = expandedPluginId.value === id ? null : id;
}

/** 切换插件启用状态 */
async function handleTogglePlugin(plugin: PluginInfo) {
  try {
    await pluginsStore.togglePlugin(plugin.id, !plugin.enabled);
  }
  catch (e) {
    logger.error('settings', '切换插件状态失败', e);
  }
}

/** 从目录路径安装第三方插件 */
async function installFromPath(sourcePath: string) {
  if (!sourcePath || isInstalling.value)
    return;
  isInstalling.value = true;
  installMessage.value = null;
  try {
    const id = await pluginsStore.installThirdParty(sourcePath);
    installMessage.value = t('settings.install.success', { id });
  }
  catch (e) {
    installMessage.value = t('settings.install.failed', {
      error: e instanceof Error ? e.message : String(e),
    });
    logger.error('settings', '安装插件失败', e);
  }
  finally {
    isInstalling.value = false;
  }
}

/** 打开目录选择对话框并安装插件 */
async function handleInstallPlugin() {
  try {
    const path = await pickPluginDirectory();
    if (path)
      await installFromPath(path);
  }
  catch (e: unknown) {
    installMessage.value = t('settings.install.failed', {
      error: e instanceof Error ? e.message : String(e),
    });
    logger.error('settings', '选择插件目录失败', e);
  }
}

/** 处理拖拽安装 */
async function handleDropInstall(paths: string[]) {
  if (paths.length === 0)
    return;
  await installFromPath(paths[0]);
}

let unlistenDragDrop: UnlistenFn | null = null;

onMounted(async () => {
  await loadPluginShortcutsForDisplay();
  try {
    const win = getCurrentWebviewWindow();
    unlistenDragDrop = await win.onDragDropEvent((event) => {
      if (event.payload.type === 'over') {
        isDragOver.value = true;
      }
      else if (event.payload.type === 'leave') {
        isDragOver.value = false;
      }
      else if (event.payload.type === 'drop') {
        isDragOver.value = false;
        void handleDropInstall(event.payload.paths);
      }
    });
  }
  catch (e: unknown) {
    logger.debug('settings', '注册插件拖拽安装监听失败（非 Tauri 环境可忽略）', e);
  }
});

onUnmounted(() => {
  if (unlistenDragDrop)
    void unlistenDragDrop();
});
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Puzzle :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.plugins.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.plugins.desc') }}
        </p>
      </div>
    </div>

    <div v-if="pluginsStore.isLoading" class="empty-hint">
      {{ $t('settings.plugins.loadingPlugins') }}
    </div>
    <div v-else-if="installedPlugins.length === 0" class="empty-hint">
      {{ $t('settings.plugins.noPlugins') }}
    </div>

    <ul v-else class="plugin-list">
      <li v-for="plugin in installedPlugins" :key="plugin.id" class="plugin-item">
        <div class="plugin-header" @click="toggleExpand(plugin.id)">
          <div class="plugin-icon-wrap">
            <component :is="getPluginIcon(plugin.icon || 'puzzle')" :size="20" />
          </div>
          <div class="plugin-info">
            <div class="plugin-name-row">
              <span class="plugin-name">{{ plugin.name }}</span>
              <span class="plugin-version">v{{ plugin.version }}</span>
              <span v-if="plugin.builtin" class="plugin-badge builtin">{{ $t('settings.plugins.builtin') }}</span>
              <span v-else class="plugin-badge third-party">{{ $t('settings.plugins.thirdParty') }}</span>
            </div>
            <span class="plugin-desc">{{ plugin.description }}</span>
          </div>
          <div class="plugin-actions" @click.stop>
            <!-- 启用/禁用开关 -->
            <label class="toggle">
              <input type="checkbox" :checked="plugin.enabled" @change="handleTogglePlugin(plugin)">
              <span class="toggle-slider" />
            </label>
            <!-- 卸载按钮 -->
            <button class="uninstall-btn" :title="$t('common.uninstall')" @click="handleUninstallPlugin(plugin.id)">
              <Trash2 :size="13" />
            </button>
          </div>
          <component :is="expandedPluginId === plugin.id ? ChevronDown : ChevronRight" :size="16" class="expand-icon" />
        </div>

        <!-- 插件详情 -->
        <div v-if="expandedPluginId === plugin.id" class="plugin-detail">
          <div class="detail-grid">
            <div class="detail-item">
              <span class="detail-label">{{ $t('common.author') }}</span>
              <span class="detail-value">{{ plugin.author }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">{{ $t('common.version') }}</span>
              <span class="detail-value">{{ plugin.version }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">{{ $t('settings.plugins.type') }}</span>
              <span class="detail-value">{{
                plugin.builtin ? $t('settings.plugins.builtinPlugin') : $t('settings.plugins.thirdPartyPlugin')
              }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">{{ $t('settings.plugins.permissions') }}</span>
              <span class="detail-value">{{
                plugin.permissions.length ? plugin.permissions.join(', ') : $t('settings.plugins.noPermissions')
              }}</span>
            </div>
          </div>
          <div v-if="plugin.features.length > 0" class="commands-section">
            <span class="detail-section-title">{{ $t('settings.plugins.commands') }}</span>
            <ul class="command-list">
              <li v-for="feature in plugin.features" :key="feature.code" class="command-item">
                <div class="command-info">
                  <span class="command-title">{{
                    feature.cmds.find((c: FeatureCmd): c is string => typeof c === 'string') || feature.code
                  }}</span>
                  <span class="command-subtitle">{{ feature.explain }}</span>
                </div>
                <kbd
                  v-if="
                    shortcutBindings.find((b) => b.pluginId === plugin.id && b.commandName === feature.code)?.shortcut
                  "
                  class="command-shortcut"
                >
                  {{
                    formatShortcut(
                      shortcutBindings.find((b) => b.pluginId === plugin.id && b.commandName === feature.code)
                        ?.shortcut || '',
                    )
                  }}
                </kbd>
                <span v-else class="no-shortcut">{{ $t('settings.shortcuts.notSet') }}</span>
              </li>
            </ul>
          </div>
        </div>
      </li>
    </ul>

    <!-- 安装第三方插件区域 -->
    <div class="install-zone" :class="{ 'drag-over': isDragOver }">
      <button class="install-btn" :disabled="isInstalling" @click="handleInstallPlugin">
        <FolderPlus :size="16" />
        {{ isInstalling ? $t('settings.install.installing') : $t('settings.install.title') }}
      </button>
      <span class="install-hint">{{ $t('settings.install.hint') }}</span>
      <p v-if="installMessage" class="install-message">
        {{ installMessage }}
      </p>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
@import './PluginsSettingsSection.css';
</style>
