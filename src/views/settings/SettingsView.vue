<!-- @author ygw -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, type Component } from 'vue';
import { useRouter } from 'vue-router';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  ArrowLeft,
  Settings,
  Palette,
  Keyboard,
  Clipboard,
  Puzzle,
  Braces,
  Clock,
  Calculator,
  ClipboardList,
  Binary,
  Download,
  ChevronDown,
  ChevronRight,
  FolderPlus,
} from 'lucide-vue-next';
import { useSettingsStore, type ThemeMode } from '@/stores/settings';
import { usePluginsStore } from '@/stores/plugins';
import { pickPluginDirectory, getPluginShortcuts, setPluginShortcut } from '@/services/tauri';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import ShortcutRecorder from '@/components/settings/ShortcutRecorder.vue';
import type { PluginInfo } from '@/types';
import type { UnlistenFn } from '@tauri-apps/api/event';

const router = useRouter();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();

/** 当前选中的设置分类 */
const activeSection = ref('general');

/** 展开的插件 ID */
const expandedPluginId = ref<string | null>(null);

/** 安装插件状态 */
const isInstalling = ref(false);
const installMessage = ref<string | null>(null);
const isDragOver = ref(false);

/** 快捷键相关状态 */
const shortcutError = ref<string | null>(null);
const customPluginShortcuts = ref<Record<string, string>>({});

let unlistenDragDrop: UnlistenFn | null = null;

/** 设置分类列表 */
const sections = [
  { id: 'general', label: '通用', icon: Settings },
  { id: 'appearance', label: '外观', icon: Palette },
  { id: 'shortcuts', label: '快捷键', icon: Keyboard },
  { id: 'clipboard', label: '剪贴板', icon: Clipboard },
  { id: 'plugins', label: '插件', icon: Puzzle },
];

/** 全局快捷键列表（Launcher 唤起支持自定义） */
const globalShortcuts = computed(() => [
  {
    action: '打开 Launcher',
    keys: formatShortcut(settingsStore.globalShortcut || 'Option+Space'),
    editable: true,
  },
  { action: '操作面板', keys: formatShortcut('meta+k'), editable: false },
  { action: '打开设置', keys: formatShortcut('meta+,'), editable: false },
  { action: '关闭窗口', keys: 'Esc', editable: false },
]);

/** 自定义插件快捷键的 Map 键 */
function pluginShortcutKey(pluginId: string, commandName: string): string {
  return `${pluginId}:${commandName}`;
}

/**
 * 获取命令生效的快捷键（自定义覆盖 manifest 默认值）
 * @param plugin 插件信息
 * @param command 插件命令
 * @returns 生效快捷键
 */
function effectiveShortcut(plugin: PluginInfo, command: { name: string; shortcut: string }): string {
  const custom = customPluginShortcuts.value[pluginShortcutKey(plugin.id, command.name)];
  return custom ?? command.shortcut;
}

/** 可编辑的插件快捷键列表 */
const editablePluginShortcuts = computed(() => {
  const list: Array<{
    pluginId: string;
    commandName: string;
    title: string;
    pluginName: string;
    effective: string;
  }> = [];
  for (const plugin of pluginsStore.plugins) {
    if (!plugin.enabled || !plugin.installed) continue;
    for (const cmd of plugin.commands) {
      list.push({
        pluginId: plugin.id,
        commandName: cmd.name,
        title: cmd.title,
        pluginName: plugin.name,
        effective: effectiveShortcut(plugin, cmd),
      });
    }
  }
  return list;
});

/** 插件图标映射 */
const pluginIconMap: Record<string, Component> = {
  braces: Braces,
  clock: Clock,
  calculator: Calculator,
  clipboard: Clipboard,
  'clipboard-list': ClipboardList,
  binary: Binary,
  puzzle: Puzzle,
};

/**
 * 获取插件图标组件
 * @param iconName 图标名称
 */
function getPluginIcon(iconName: string): Component {
  return pluginIconMap[iconName] ?? Puzzle;
}

/** 返回 Launcher */
function goBack() {
  router.push('/');
}

/**
 * 更新主题设置
 * @param theme 主题模式
 */
async function updateTheme(theme: ThemeMode) {
  try {
    await settingsStore.updateSetting('theme', theme);
  } catch (e) {
    console.error('更新主题失败:', e);
  }
}

/**
 * 更新语言设置
 * @param lang 语言代码
 */
async function updateLanguage(lang: string) {
  try {
    await settingsStore.updateSetting('language', lang);
  } catch (e) {
    console.error('更新语言失败:', e);
  }
}

/**
 * 切换插件展开状态
 * @param id 插件 ID
 */
function toggleExpand(id: string) {
  expandedPluginId.value = expandedPluginId.value === id ? null : id;
}

/**
 * 切换插件启用状态
 * @param plugin 插件信息
 */
async function handleTogglePlugin(plugin: PluginInfo) {
  try {
    await pluginsStore.togglePlugin(plugin.id, !plugin.enabled);
  } catch (e) {
    console.error('切换插件状态失败:', e);
  }
}

/**
 * 重新安装插件
 * @param id 插件 ID
 */
async function handleReinstall(id: string) {
  try {
    await pluginsStore.installPlugin(id);
  } catch (e) {
    console.error('重新安装插件失败:', e);
  }
}

/**
 * 从目录路径安装第三方插件
 * @param sourcePath 插件目录路径
 */
async function installFromPath(sourcePath: string) {
  if (!sourcePath || isInstalling.value) return;
  isInstalling.value = true;
  installMessage.value = null;
  try {
    const id = await pluginsStore.installThirdParty(sourcePath);
    installMessage.value = `插件 ${id} 安装成功`;
  } catch (e) {
    installMessage.value = e instanceof Error ? e.message : '安装失败';
    console.error('安装插件失败:', e);
  } finally {
    isInstalling.value = false;
  }
}

/** 打开目录选择对话框并安装插件 */
async function handleInstallPlugin() {
  try {
    const path = await pickPluginDirectory();
    if (path) {
      await installFromPath(path);
    }
  } catch (e) {
    installMessage.value = e instanceof Error ? e.message : '选择目录失败';
  }
}

/** 处理拖拽安装 */
async function handleDropInstall(paths: string[]) {
  if (paths.length === 0) return;
  await installFromPath(paths[0]);
}

/** 加载自定义插件快捷键 */
async function loadPluginShortcuts() {
  try {
    const list = await getPluginShortcuts();
    const map: Record<string, string> = {};
    for (const item of list) {
      map[pluginShortcutKey(item.plugin_id, item.command_name)] = item.shortcut;
    }
    customPluginShortcuts.value = map;
  } catch (e) {
    console.error('加载插件快捷键失败:', e);
  }
}

/**
 * 更新全局唤起快捷键
 * @param shortcut 新快捷键
 */
async function handleSetLauncherShortcut(shortcut: string) {
  shortcutError.value = null;
  try {
    await settingsStore.updateGlobalShortcut(shortcut);
  } catch (e) {
    shortcutError.value = e instanceof Error ? e.message : '快捷键设置失败';
  }
}

/**
 * 更新插件命令快捷键
 * @param pluginId 插件 ID
 * @param commandName 命令名称
 * @param shortcut 新快捷键（空字符串清除）
 */
async function handleSetPluginShortcut(pluginId: string, commandName: string, shortcut: string) {
  shortcutError.value = null;
  try {
    const canonical = await setPluginShortcut(pluginId, commandName, shortcut);
    const next = { ...customPluginShortcuts.value };
    const key = pluginShortcutKey(pluginId, commandName);
    if (canonical) {
      next[key] = canonical;
    } else {
      delete next[key];
    }
    customPluginShortcuts.value = next;
  } catch (e) {
    shortcutError.value = e instanceof Error ? e.message : '快捷键设置失败';
  }
}

/** Esc 返回 */
useKeyboard([
  {
    key: 'Escape',
    handler: () => goBack(),
    fireInInput: true,
  },
]);

onMounted(async () => {
  settingsStore.loadSettings();
  pluginsStore.loadPlugins();
  void loadPluginShortcuts();

  try {
    const win = getCurrentWebviewWindow();
    unlistenDragDrop = await win.onDragDropEvent((event) => {
      if (activeSection.value !== 'plugins') return;
      if (event.payload.type === 'over') {
        isDragOver.value = true;
      } else if (event.payload.type === 'leave') {
        isDragOver.value = false;
      } else if (event.payload.type === 'drop') {
        isDragOver.value = false;
        void handleDropInstall(event.payload.paths);
      }
    });
  } catch {
    // 非 Tauri 环境忽略
  }
});

onUnmounted(() => {
  if (unlistenDragDrop) {
    void unlistenDragDrop();
  }
});
</script>

<template>
  <div class="settings-view">
    <header class="settings-header" data-tauri-drag-region>
      <button class="back-btn" @click="goBack">
        <ArrowLeft :size="16" />
      </button>
      <h1 class="settings-title" data-tauri-drag-region>设置</h1>
    </header>

    <div class="settings-body">
      <!-- 左侧导航 -->
      <nav class="settings-nav">
        <button
          v-for="section in sections"
          :key="section.id"
          :class="['nav-item', { active: activeSection === section.id }]"
          @click="activeSection = section.id"
        >
          <component :is="section.icon" :size="16" class="nav-icon" />
          <span class="nav-label">{{ section.label }}</span>
        </button>
      </nav>

      <!-- 右侧内容 -->
      <main class="settings-content">
        <!-- 通用设置 -->
        <section v-if="activeSection === 'general'" class="settings-section">
          <h2 class="section-title">通用</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">主题</span>
              <span class="setting-desc">选择应用外观主题</span>
            </div>
            <select
              :value="settingsStore.theme"
              class="setting-select"
              @change="updateTheme(($event.target as HTMLSelectElement).value as ThemeMode)"
            >
              <option value="system">跟随系统</option>
              <option value="light">浅色</option>
              <option value="dark">深色</option>
            </select>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">语言</span>
              <span class="setting-desc">界面显示语言</span>
            </div>
            <select
              :value="settingsStore.language"
              class="setting-select"
              @change="updateLanguage(($event.target as HTMLSelectElement).value)"
            >
              <option value="zh-CN">简体中文</option>
              <option value="en-US">English</option>
            </select>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">文件搜索</span>
              <span class="setting-desc">在搜索结果中包含本地文件（使用 macOS Spotlight）</span>
            </div>
            <label class="toggle">
              <input
                type="checkbox"
                :checked="settingsStore.fileSearchEnabled"
                @change="
                  settingsStore.updateSetting(
                    'file_search_enabled',
                    ($event.target as HTMLInputElement).checked ? 'true' : 'false',
                  )
                "
              />
              <span class="toggle-slider" />
            </label>
          </div>
        </section>

        <!-- 外观设置 -->
        <section v-if="activeSection === 'appearance'" class="settings-section">
          <h2 class="section-title">外观</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">紧凑模式</span>
              <span class="setting-desc">减小间距，显示更多内容</span>
            </div>
            <label class="toggle">
              <input
                type="checkbox"
                :checked="settingsStore.compactMode"
                @change="
                  settingsStore.updateSetting(
                    'compact_mode',
                    ($event.target as HTMLInputElement).checked ? 'true' : 'false',
                  )
                "
              />
              <span class="toggle-slider" />
            </label>
          </div>
        </section>

        <!-- 快捷键设置 -->
        <section v-if="activeSection === 'shortcuts'" class="settings-section">
          <h2 class="section-title">快捷键</h2>
          <p class="section-desc">点击快捷键后按下新的组合键即可自定义（需包含 Command / Control / Option）</p>
          <p v-if="shortcutError" class="shortcut-error">{{ shortcutError }}</p>

          <h3 class="subsection-title">全局快捷键</h3>
          <ul class="shortcut-list">
            <li
              v-for="shortcut in globalShortcuts"
              :key="shortcut.action"
              class="shortcut-item"
            >
              <span class="shortcut-action">{{ shortcut.action }}</span>
              <ShortcutRecorder
                v-if="shortcut.editable"
                :model-value="settingsStore.globalShortcut"
                @update:model-value="handleSetLauncherShortcut"
              />
              <kbd v-else class="shortcut-keys">{{ shortcut.keys }}</kbd>
            </li>
          </ul>

          <h3 class="subsection-title">插件快捷键</h3>
          <ul v-if="editablePluginShortcuts.length > 0" class="shortcut-list">
            <li
              v-for="(shortcut, index) in editablePluginShortcuts"
              :key="`${shortcut.pluginId}-${shortcut.commandName}-${index}`"
              class="shortcut-item"
            >
              <div class="shortcut-info">
                <span class="shortcut-action">{{ shortcut.title }}</span>
                <span class="shortcut-plugin">{{ shortcut.pluginName }}</span>
              </div>
              <ShortcutRecorder
                :model-value="shortcut.effective"
                allow-clear
                @update:model-value="
                  (value: string) =>
                    handleSetPluginShortcut(shortcut.pluginId, shortcut.commandName, value)
                "
              />
            </li>
          </ul>
          <p v-else class="section-desc">暂无可用插件</p>
        </section>

        <!-- 剪贴板设置 -->
        <section v-if="activeSection === 'clipboard'" class="settings-section">
          <h2 class="section-title">剪贴板</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">记录剪贴板历史</span>
              <span class="setting-desc">自动保存复制的文本内容</span>
            </div>
            <label class="toggle">
              <input
                type="checkbox"
                :checked="settingsStore.clipboardEnabled"
                @change="
                  settingsStore.updateSetting(
                    'clipboard_enabled',
                    ($event.target as HTMLInputElement).checked ? 'true' : 'false',
                  )
                "
              />
              <span class="toggle-slider" />
            </label>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">历史记录数量</span>
              <span class="setting-desc">最多保存的条目数</span>
            </div>
            <select
              :value="settingsStore.clipboardLimit"
              class="setting-select"
              @change="
                settingsStore.updateSetting(
                  'clipboard_limit',
                  ($event.target as HTMLSelectElement).value,
                )
              "
            >
              <option :value="25">25 条</option>
              <option :value="50">50 条</option>
              <option :value="100">100 条</option>
              <option :value="200">200 条</option>
            </select>
          </div>
        </section>

        <!-- 插件设置 -->
        <section v-if="activeSection === 'plugins'" class="settings-section">
          <h2 class="section-title">插件</h2>
          <p class="section-desc">管理已安装的插件，或安装第三方插件</p>

          <div
            class="install-zone"
            :class="{ 'drag-over': isDragOver }"
          >
            <button
              class="install-btn"
              :disabled="isInstalling"
              @click="handleInstallPlugin"
            >
              <FolderPlus :size="16" />
              {{ isInstalling ? '安装中...' : '安装插件' }}
            </button>
            <span class="install-hint">或将插件目录拖拽到此处</span>
            <p v-if="installMessage" class="install-message">{{ installMessage }}</p>
          </div>

          <div v-if="pluginsStore.isLoading" class="loading-text">加载中...</div>

          <ul v-else class="plugin-list">
            <li
              v-for="plugin in pluginsStore.plugins"
              :key="plugin.id"
              class="plugin-item"
            >
              <div class="plugin-header" @click="toggleExpand(plugin.id)">
                <div class="plugin-icon-wrap">
                  <component :is="getPluginIcon(plugin.icon)" :size="20" />
                </div>
                <div class="plugin-info">
                  <div class="plugin-name-row">
                    <span class="plugin-name">{{ plugin.name }}</span>
                    <span class="plugin-version">v{{ plugin.version }}</span>
                    <span v-if="plugin.builtin" class="plugin-badge">内置</span>
                  </div>
                  <span class="plugin-desc">{{ plugin.description }}</span>
                </div>
                <div class="plugin-actions" @click.stop>
                  <button
                    v-if="!plugin.installed"
                    class="reinstall-btn"
                    @click="handleReinstall(plugin.id)"
                  >
                    <Download :size="14" />
                    重新安装
                  </button>
                  <label v-else class="toggle">
                    <input
                      type="checkbox"
                      :checked="plugin.enabled"
                      @change="handleTogglePlugin(plugin)"
                    />
                    <span class="toggle-slider" />
                  </label>
                </div>
                <component
                  :is="expandedPluginId === plugin.id ? ChevronDown : ChevronRight"
                  :size="16"
                  class="expand-icon"
                />
              </div>

              <!-- 插件详情 -->
              <div v-if="expandedPluginId === plugin.id" class="plugin-detail">
                <div class="detail-row">
                  <span class="detail-label">作者</span>
                  <span class="detail-value">{{ plugin.author }}</span>
                </div>
                <div class="detail-row">
                  <span class="detail-label">权限</span>
                  <span class="detail-value">
                    {{ plugin.permissions.length ? plugin.permissions.join(', ') : '无' }}
                  </span>
                </div>
                <div v-if="plugin.commands.length > 0" class="commands-section">
                  <span class="detail-label">命令与快捷键</span>
                  <ul class="command-list">
                    <li
                      v-for="cmd in plugin.commands"
                      :key="cmd.name"
                      class="command-item"
                    >
                      <div class="command-info">
                        <span class="command-title">{{ cmd.title }}</span>
                        <span class="command-subtitle">{{ cmd.subtitle }}</span>
                      </div>
                      <kbd v-if="effectiveShortcut(plugin, cmd)" class="command-shortcut">
                        {{ formatShortcut(effectiveShortcut(plugin, cmd)) }}
                      </kbd>
                      <span v-else class="no-shortcut">未设置</span>
                    </li>
                  </ul>
                </div>
              </div>
            </li>
          </ul>
        </section>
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

.settings-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-accent);
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.back-btn:hover {
  background: var(--color-bg-tertiary);
}

.settings-title {
  font-size: 14px;
  font-weight: 600;
  user-select: none;
}

.settings-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.settings-nav {
  width: 180px;
  padding: 8px;
  border-right: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition: all 0.1s ease;
}

.nav-item:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.nav-item.active {
  background: var(--color-accent);
  color: #ffffff;
}

.nav-icon {
  flex-shrink: 0;
}

.settings-content {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px;
}

.settings-section {
  max-width: 560px;
}

.section-title {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 4px;
}

.section-desc {
  font-size: 13px;
  color: var(--color-text-tertiary);
  margin-bottom: 16px;
}

.shortcut-error {
  font-size: 12px;
  color: var(--color-error);
  margin: -8px 0 12px;
}

.subsection-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-secondary);
  margin: 16px 0 6px;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 0;
  border-bottom: 1px solid var(--color-border-light);
  gap: 16px;
}

.setting-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.setting-label {
  font-size: 14px;
  font-weight: 500;
}

.setting-desc {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.setting-select {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  min-width: 120px;
}

/* Toggle 开关 */
.toggle {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  cursor: pointer;
}

.toggle input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider {
  position: absolute;
  inset: 0;
  background: var(--color-bg-tertiary);
  border-radius: 12px;
  transition: background 0.2s ease;
}

.toggle-slider::before {
  content: '';
  position: absolute;
  width: 20px;
  height: 20px;
  left: 2px;
  bottom: 2px;
  background: #ffffff;
  border-radius: 50%;
  transition: transform 0.2s ease;
  box-shadow: var(--shadow-sm);
}

.toggle input:checked + .toggle-slider {
  background: var(--color-accent);
}

.toggle input:checked + .toggle-slider::before {
  transform: translateX(20px);
}

/* 快捷键列表 */
.shortcut-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shortcut-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
}

.shortcut-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shortcut-action {
  font-size: 14px;
}

.shortcut-plugin {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.shortcut-keys {
  padding: 4px 8px;
  font-size: 12px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
}

/* 插件安装区 */
.install-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px;
  margin-bottom: 16px;
  border: 2px dashed var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  transition: border-color 0.15s ease, background 0.15s ease;
}

.install-zone.drag-over {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-secondary));
}

.install-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: 1px solid var(--color-accent);
  background: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s ease;
}

.install-btn:hover:not(:disabled) {
  background: var(--color-accent-hover);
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

/* 插件列表 */
.loading-text {
  color: var(--color-text-tertiary);
  font-size: 13px;
  padding: 20px 0;
}

.plugin-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plugin-item {
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.plugin-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  cursor: pointer;
  transition: background 0.1s ease;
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
  color: var(--color-text-secondary);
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
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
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
}

.reinstall-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}

.expand-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.plugin-detail {
  padding: 12px 16px 16px 64px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.detail-row {
  display: flex;
  gap: 12px;
  margin-bottom: 8px;
  font-size: 13px;
}

.detail-label {
  color: var(--color-text-tertiary);
  min-width: 60px;
}

.detail-value {
  color: var(--color-text-primary);
}

.commands-section {
  margin-top: 12px;
}

.command-list {
  list-style: none;
  margin-top: 8px;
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
</style>
