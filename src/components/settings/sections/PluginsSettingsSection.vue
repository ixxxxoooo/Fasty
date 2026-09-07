<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { UnlistenFn } from '@tauri-apps/api/event';
import type { Component } from 'vue';
import type { PluginInfo } from '@/types';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ChevronDown, ChevronRight, FolderPlus, Puzzle, Trash2 } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatShortcut } from '@/composables/useKeyboard';
import { getPluginShortcuts, pickPluginDirectory } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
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
    console.error('卸载插件失败:', e);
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
    console.error('加载插件快捷键失败:', e);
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
    console.error('切换插件状态失败:', e);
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
    console.error('安装插件失败:', e);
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
  catch (e) {
    installMessage.value = t('settings.install.failed', {
      error: e instanceof Error ? e.message : String(e),
    });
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
  catch {
    // 非 Tauri 环境忽略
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
                    feature.cmds.find((c: any) => typeof c === 'string') || feature.code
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
/* ─── 插件安装区 ─── */
.install-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px;
  margin-top: 16px;
  margin-bottom: 16px;
  border: 2px dashed var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  transition: all 0.15s;
}
.install-zone.drag-over {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-secondary));
}

.install-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 20px;
  border: none;
  background: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s;
}
.install-btn:hover:not(:disabled) {
  filter: brightness(1.1);
}
.install-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.install-hint {
  font-size: 12px;
  color: var(--color-text-tertiary);
}
.install-message {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-top: 4px;
}

/* ─── 插件列表 ─── */
.plugin-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plugin-item {
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
  transition: border-color 0.1s;
}
.plugin-item:hover {
  border-color: var(--color-border);
}

.plugin-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  cursor: pointer;
  transition: background 0.1s;
}
.plugin-header:hover {
  background: var(--color-bg-secondary);
}

.plugin-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  color: var(--color-accent);
  flex-shrink: 0;
}

.plugin-info {
  flex: 1;
  min-width: 0;
}

.plugin-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.plugin-name {
  font-size: 14px;
  font-weight: 500;
}
.plugin-version {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.plugin-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  font-weight: 500;
}
.plugin-badge.builtin {
  background: color-mix(in srgb, var(--color-accent) 15%, var(--color-bg-primary));
  color: var(--color-accent);
}
.plugin-badge.third-party {
  background: color-mix(in srgb, #f59e0b 15%, var(--color-bg-primary));
  color: #b45309;
}

.plugin-desc {
  font-size: 12px;
  color: var(--color-text-tertiary);
  margin-top: 2px;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.reinstall-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border: 1px solid var(--color-accent);
  background: transparent;
  color: var(--color-accent);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s;
}
.reinstall-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}

.expand-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

/* ─── 插件详情 ─── */
.plugin-detail {
  padding: 14px 16px 16px 64px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
  margin-bottom: 12px;
}
.detail-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.detail-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.detail-value {
  font-size: 13px;
  color: var(--color-text-primary);
}

.detail-section-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
  margin-bottom: 6px;
  display: block;
}

.commands-section {
  margin-top: 8px;
}

.command-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.command-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--color-bg-primary);
  border-radius: var(--radius-md);
}
.command-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.command-title {
  font-size: 13px;
  font-weight: 500;
}
.command-subtitle {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.command-shortcut {
  padding: 3px 8px;
  font-size: 11px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
}
.no-shortcut {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.detail-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.detail-value {
  font-size: 13px;
  color: var(--color-text-primary);
}
.detail-section-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
  margin-bottom: 6px;
  display: block;
}
</style>
