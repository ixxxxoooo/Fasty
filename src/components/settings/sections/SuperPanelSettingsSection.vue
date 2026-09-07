<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { AccessibilityStatus } from '@/services/tauri';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardList,
  Layers,
  Mouse,
  Plus,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Timer,
  X,
} from 'lucide-vue-next';
import { computed, onMounted, ref } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import ShortcutRecorder from '@/components/settings/ShortcutRecorder.vue';
import {

  getAccessibilityStatus,
  getSuperPanelMiddleClickEnabled,
  getSuperPanelMouseEnabled,
  getSuperPanelMouseThreshold,
  openAccessibilitySettings,
  requestAccessibilityPermission,
  setSuperPanelMiddleClickEnabled,
  setSuperPanelMouseEnabled,
  setSuperPanelMouseThreshold,
} from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { getPluginIconComponent } from '@/utils/pluginIcons';

const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();

// ─── 超级面板配置状态 ───
const superPanelMouseEnabled = ref(true);
const superPanelMouseThreshold = ref(450);
const superPanelMiddleClickEnabled = ref(false);
const accessibilityGranted = ref(true);
/** 辅助功能诊断详情（路径不一致时用于提示） */
const accessibilityStatus = ref<AccessibilityStatus | null>(null);

/** 加载超级面板配置 */
async function loadSuperPanelConfig() {
  try {
    superPanelMouseEnabled.value = await getSuperPanelMouseEnabled();
    superPanelMouseThreshold.value = await getSuperPanelMouseThreshold();
    superPanelMiddleClickEnabled.value = await getSuperPanelMiddleClickEnabled();
    await refreshAccessibilityStatus();
  }
  catch (e) {
    console.error('加载超级面板配置失败:', e);
  }
}

/** 切换鼠标长按触发开关 */
async function toggleSuperPanelMouse(enabled: boolean) {
  superPanelMouseEnabled.value = enabled;
  try {
    await setSuperPanelMouseEnabled(enabled);
  }
  catch (e) {
    console.error('设置超级面板鼠标触发失败:', e);
  }
}

/** 切换鼠标中键触发开关 */
async function toggleSuperPanelMiddleClick(enabled: boolean) {
  superPanelMiddleClickEnabled.value = enabled;
  try {
    await setSuperPanelMiddleClickEnabled(enabled);
  }
  catch (e) {
    console.error('设置超级面板中键触发失败:', e);
  }
}

/** 更新鼠标长按阈值 */
async function updateMouseThreshold(value: number) {
  superPanelMouseThreshold.value = value;
  try {
    await setSuperPanelMouseThreshold(value);
  }
  catch (e) {
    console.error('设置超级面板阈值失败:', e);
  }
}

/** 请求辅助功能权限 */
async function handleRequestAccessibility() {
  try {
    const granted = await requestAccessibilityPermission();
    accessibilityGranted.value = granted;
    await refreshAccessibilityStatus();
  }
  catch (e) {
    console.error('请求辅助功能权限失败:', e);
  }
}

/** 刷新权限状态（含可执行路径诊断） */
async function refreshAccessibilityStatus() {
  try {
    const status = await getAccessibilityStatus();
    accessibilityStatus.value = status;
    accessibilityGranted.value = status.trusted;
  }
  catch (e) {
    console.error('检查权限失败:', e);
  }
}

/** 打开系统辅助功能设置 */
async function handleOpenAccessibilitySettings() {
  try {
    await openAccessibilitySettings();
  }
  catch (e) {
    console.error('打开辅助功能设置失败:', e);
  }
}
/** 清空最近使用记录 */
const clearRecentSuccess = ref(false);
async function handleClearRecentUsage() {
  try {
    await settingsStore.updateSetting('recent_usage', '[]');
    clearRecentSuccess.value = true;
    setTimeout(() => {
      clearRecentSuccess.value = false;
    }, 2500);
  }
  catch (e) {
    console.error('清空最近使用记录失败:', e);
  }
}

/** 更新面板不透明度 */
async function updateSuperPanelOpacity(val: number) {
  await settingsStore.updateSetting('super_panel_opacity', String(val));
}

/** 更新背景模糊度 */
async function updateSuperPanelBlur(val: number) {
  await settingsStore.updateSetting('super_panel_blur', String(val));
}

/** 切换最近使用展示开关 */
async function toggleSuperPanelShowRecents(enabled: boolean) {
  await settingsStore.updateSetting('super_panel_show_recents', String(enabled));
}

/** 切换剪贴板预览卡片展示开关 */
async function toggleSuperPanelShowClipboard(enabled: boolean) {
  await settingsStore.updateSetting('super_panel_show_clipboard', String(enabled));
}

// ── 超级面板常用工具管理 ──
const selectedToolToAdd = ref('');
const resetQuickToolsSuccess = ref(false);

/** 获取当前配置的常用工具完整列表（含插件信息） */
const activeQuickTools = computed(() => {
  return settingsStore.superPanelQuickTools.map((id) => {
    const plugin = pluginsStore.plugins.find(p => p.id === id);
    return {
      id,
      name: plugin?.name || id,
      icon: plugin?.icon || 'puzzle',
    };
  });
});

/** 可供添加到常用的候选插件列表（排除已添加项） */
const availableToolsToAdd = computed(() => {
  const currentSet = new Set(settingsStore.superPanelQuickTools);
  return pluginsStore.plugins.filter(p => !currentSet.has(p.id));
});

/** 上移常用工具 */
async function moveQuickToolUp(index: number) {
  if (index <= 0)
    return;
  const list = [...settingsStore.superPanelQuickTools];
  const [item] = list.splice(index, 1);
  list.splice(index - 1, 0, item);
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
}

/** 下移常用工具 */
async function moveQuickToolDown(index: number) {
  if (index >= settingsStore.superPanelQuickTools.length - 1)
    return;
  const list = [...settingsStore.superPanelQuickTools];
  const [item] = list.splice(index, 1);
  list.splice(index + 1, 0, item);
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
}

/** 移除常用工具 */
async function removeQuickTool(id: string) {
  if (settingsStore.superPanelQuickTools.length <= 1)
    return;
  const list = settingsStore.superPanelQuickTools.filter(t => t !== id);
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
}

/** 添加常用工具 */
async function addQuickTool() {
  if (!selectedToolToAdd.value)
    return;
  const list = [...settingsStore.superPanelQuickTools, selectedToolToAdd.value];
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
  selectedToolToAdd.value = '';
}

/** 恢复默认常用工具 */
async function resetDefaultQuickTools() {
  const defaults = [
    'screenshot',
    'clipboard-history',
    'translator',
    'ai-chat',
    'memo',
    'calc-pad',
    'system-info',
    'json-formatter',
  ];
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(defaults));
  resetQuickToolsSuccess.value = true;
  setTimeout(() => {
    resetQuickToolsSuccess.value = false;
  }, 2500);
}

/** 更新超级面板快捷键 */
async function handleSetSuperPanelShortcut(shortcut: string) {
  try {
    await settingsStore.updateSuperPanelShortcut(shortcut);
  }
  catch (e) {
    console.error('设置超级面板快捷键失败:', e);
  }
}

/** 获取插件图标组件 */
function getPluginIcon(iconName: string): Component {
  return getPluginIconComponent(iconName);
}

onMounted(() => {
  void loadSuperPanelConfig();
});
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Sparkles :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.superPanel.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.superPanel.desc') }}
        </p>
      </div>
    </div>

    <!-- 1. 唤醒与触发方式 -->
    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.superPanel.groupTrigger') }}
      </h3>

      <!-- 超级面板快捷键 -->
      <div class="hk-table">
        <div class="hk-row">
          <span class="hk-name">{{ $t('settings.superPanel.shortcut') }}</span>
          <ShortcutRecorder
            compact
            :model-value="settingsStore.superPanelShortcut || 'Option+C'"
            @update:model-value="handleSetSuperPanelShortcut"
          />
        </div>
      </div>

      <!-- 鼠标长按触发开关 -->
      <div class="setting-row">
        <div class="setting-info">
          <Mouse :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.mouseEnabled') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.mouseEnabledDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="superPanelMouseEnabled"
            @change="toggleSuperPanelMouse(($event.target as HTMLInputElement).checked)"
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <!-- 长按阈值 -->
      <div v-if="superPanelMouseEnabled" class="setting-row">
        <div class="setting-info">
          <Timer :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.mouseThreshold') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.mouseThresholdDesc') }}</span>
          </div>
        </div>
        <div class="temp-control">
          <input
            type="range"
            class="temp-slider"
            :value="superPanelMouseThreshold"
            min="50"
            max="1000"
            step="50"
            @input="updateMouseThreshold(parseInt(($event.target as HTMLInputElement).value))"
          >
          <span class="temp-value">{{ superPanelMouseThreshold }}ms</span>
        </div>
      </div>

      <!-- 鼠标中键触发开关 -->
      <div class="setting-row">
        <div class="setting-info">
          <Mouse :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.middleClickEnabled') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.middleClickEnabledDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="superPanelMiddleClickEnabled"
            @change="toggleSuperPanelMiddleClick(($event.target as HTMLInputElement).checked)"
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <!-- 辅助功能权限状态（始终显示，便于排查授权） -->
      <div class="setting-row permission-row">
        <div class="setting-info">
          <Shield :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.accessibilityPermission') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.accessibilityDesc') }}</span>
          </div>
        </div>
        <div class="permission-status">
          <span v-if="accessibilityGranted" class="permission-granted">
            <CheckCircle2 :size="14" /> {{ $t('settings.superPanel.granted') }}
          </span>
          <div v-else class="permission-actions">
            <button class="permission-btn" @click="handleRequestAccessibility">
              {{ $t('settings.superPanel.requestPermission') }}
            </button>
            <button class="permission-btn-secondary" @click="refreshAccessibilityStatus">
              {{ $t('settings.superPanel.checkPermission') }}
            </button>
            <button class="permission-btn-secondary" @click="handleOpenAccessibilitySettings">
              {{ $t('settings.superPanel.openSystemSettings') }}
            </button>
          </div>
        </div>
      </div>
      <!-- 未授权时展示当前进程路径，说明与 .app 勾选不是同一身份 -->
      <div v-if="accessibilityStatus && !accessibilityStatus.trusted" class="a11y-hint">
        <p class="a11y-hint-title">
          {{ $t('settings.superPanel.a11yMismatchTitle') }}
        </p>
        <code class="a11y-path">{{ accessibilityStatus.executable_path }}</code>
        <p class="a11y-hint-body">
          {{ accessibilityStatus.hint }}
        </p>
      </div>
    </div>

    <!-- 2. 面板外观与质感 -->
    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.superPanel.groupAppearance') }}
      </h3>

      <!-- 不透明度滑块 -->
      <div class="setting-row">
        <div class="setting-info">
          <Sliders :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.opacity') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.opacityDesc') }}</span>
          </div>
        </div>
        <div class="temp-control">
          <input
            type="range"
            class="temp-slider"
            :value="settingsStore.superPanelOpacity"
            min="50"
            max="100"
            step="5"
            @input="updateSuperPanelOpacity(parseInt(($event.target as HTMLInputElement).value))"
          >
          <span class="temp-value">{{ settingsStore.superPanelOpacity }}%</span>
        </div>
      </div>

      <!-- 背景模糊度滑块 -->
      <div class="setting-row">
        <div class="setting-info">
          <Layers :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.blur') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.blurDesc') }}</span>
          </div>
        </div>
        <div class="temp-control">
          <input
            type="range"
            class="temp-slider"
            :value="settingsStore.superPanelBlur"
            min="10"
            max="40"
            step="2"
            @input="updateSuperPanelBlur(parseInt(($event.target as HTMLInputElement).value))"
          >
          <span class="temp-value">{{ settingsStore.superPanelBlur }}px</span>
        </div>
      </div>

      <!-- 提示文案 -->
      <div class="sp-settings-tip">
        {{ $t('settings.superPanel.appearanceTip') }}
      </div>
    </div>

    <!-- 3. 工作台内容定制 -->
    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.superPanel.groupContent') }}
      </h3>

      <!-- “最近使用”开关 -->
      <div class="setting-row">
        <div class="setting-info">
          <Timer :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.showRecents') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.showRecentsDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settingsStore.superPanelShowRecents"
            @change="toggleSuperPanelShowRecents(($event.target as HTMLInputElement).checked)"
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <!-- “剪贴板最新”开关 -->
      <div class="setting-row">
        <div class="setting-info">
          <ClipboardList :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.showClipboard') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.showClipboardDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settingsStore.superPanelShowClipboard"
            @change="toggleSuperPanelShowClipboard(($event.target as HTMLInputElement).checked)"
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <!-- 清空最近使用记录 -->
      <div class="setting-row">
        <div class="setting-info">
          <RotateCcw :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.clearRecents') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.clearRecentsDesc') }}</span>
          </div>
        </div>
        <button class="permission-btn-secondary" @click="handleClearRecentUsage">
          <Check v-if="clearRecentSuccess" :size="12" />
          <span>{{
            clearRecentSuccess
              ? $t('settings.superPanel.clearRecentsSuccess')
              : $t('settings.superPanel.clearRecentsBtn')
          }}</span>
        </button>
      </div>
    </div>

    <!-- 4. 常用工具自定义与排序 -->
    <div class="setting-group">
      <div class="group-header-with-action">
        <div>
          <h3 class="group-title">
            {{ $t('settings.superPanel.customQuickTools') }}
          </h3>
          <p class="setting-desc">
            {{ $t('settings.superPanel.customQuickToolsDesc') }}
          </p>
        </div>
        <button class="permission-btn-secondary" @click="resetDefaultQuickTools">
          <Check v-if="resetQuickToolsSuccess" :size="12" />
          <RotateCcw v-else :size="12" />
          <span>{{
            resetQuickToolsSuccess
              ? $t('settings.superPanel.resetDefaultToolsSuccess')
              : $t('settings.superPanel.resetDefaultTools')
          }}</span>
        </button>
      </div>

      <!-- 当前已配置的常用工具列表 -->
      <div class="sp-tool-sort-list">
        <div v-for="(tool, idx) in activeQuickTools" :key="tool.id" class="sp-tool-sort-item">
          <div class="sp-tool-sort-left">
            <span class="sp-tool-sort-index">{{ idx + 1 }}</span>
            <div class="sp-tool-sort-icon">
              <component :is="getPluginIcon(tool.icon)" :size="15" />
            </div>
            <span class="sp-tool-sort-name">{{ tool.name }}</span>
            <span class="sp-tool-sort-id">{{ tool.id }}</span>
          </div>
          <div class="sp-tool-sort-actions">
            <button
              class="sp-sort-btn"
              :disabled="idx === 0"
              :title="$t('settings.superPanel.moveUp')"
              @click="moveQuickToolUp(idx)"
            >
              <ArrowUp :size="13" />
            </button>
            <button
              class="sp-sort-btn"
              :disabled="idx === activeQuickTools.length - 1"
              :title="$t('settings.superPanel.moveDown')"
              @click="moveQuickToolDown(idx)"
            >
              <ArrowDown :size="13" />
            </button>
            <button
              class="sp-sort-btn danger"
              :disabled="activeQuickTools.length <= 1"
              :title="$t('settings.superPanel.removeTool')"
              @click="removeQuickTool(tool.id)"
            >
              <X :size="13" />
            </button>
          </div>
        </div>
      </div>

      <!-- 添加新工具行 -->
      <div v-if="availableToolsToAdd.length > 0" class="sp-add-tool-row">
        <AppSelect
          v-model="selectedToolToAdd"
          :options="availableToolsToAdd.map((p) => ({ value: p.id, label: `${p.name} (${p.id})` }))"
          :placeholder="$t('settings.superPanel.selectToolToAdd')"
          style="flex: 1; min-width: 0"
        />
        <button class="sp-add-tool-btn" :disabled="!selectedToolToAdd" @click="addQuickTool">
          <Plus :size="13" />
          <span>{{ $t('settings.superPanel.addTool') }}</span>
        </button>
      </div>
      <div v-else class="sp-all-added-hint">
        <span>{{ $t('settings.superPanel.allToolsAdded') }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
.a11y-hint {
  margin: 0 0 8px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--color-warning, #e6a23c) 35%, var(--color-border));
  background: color-mix(in srgb, var(--color-warning, #e6a23c) 8%, var(--color-bg-primary));
}
.a11y-hint-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0 0 6px;
}
.a11y-path {
  display: block;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-accent);
  word-break: break-all;
  margin-bottom: 6px;
}
.a11y-hint-body {
  font-size: 11px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  margin: 0;
  white-space: pre-wrap;
}

/* ─── 超级面板权限状态 ─── */
.permission-status {
  display: flex;
  align-items: center;
  gap: 8px;
}
.permission-granted {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--color-success, #22c55e);
  font-weight: 500;
}
.permission-actions {
  display: flex;
  gap: 6px;
}
.permission-btn {
  padding: 5px 12px;
  border: none;
  background: var(--color-accent);
  color: #fff;
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: opacity 0.1s;
}
.permission-btn:hover {
  opacity: 0.9;
}
.permission-btn-secondary {
  padding: 5px 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s;
}
.permission-btn-secondary:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.temp-control {
  display: flex;
  align-items: center;
  gap: 8px;
}
.temp-slider {
  width: 120px;
  accent-color: var(--color-accent);
}
.temp-value {
  font-size: 13px;
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
  min-width: 28px;
  text-align: center;
}

/* ─── 超级面板设置专属样式 ─── */
.sp-settings-tip {
  margin-top: 12px;
  padding: 8px 12px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.group-header-with-action {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.sp-tool-sort-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.sp-tool-sort-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  transition: all 0.1s;
}

.sp-tool-sort-item:hover {
  border-color: var(--color-accent);
}

.sp-tool-sort-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sp-tool-sort-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  background: var(--color-bg-secondary);
  border-radius: 50%;
  font-size: 11px;
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.sp-tool-sort-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: var(--color-bg-secondary);
  color: var(--color-accent);
}

.sp-tool-sort-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
}

.sp-tool-sort-id {
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  padding: 1px 6px;
  border-radius: 4px;
}

.sp-tool-sort-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sp-sort-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.1s;
}

.sp-sort-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
  color: var(--color-accent);
  background: var(--color-bg-primary);
}

.sp-sort-btn.danger:hover:not(:disabled) {
  border-color: var(--color-danger, #ef4444);
  color: var(--color-danger, #ef4444);
}

.sp-sort-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.sp-add-tool-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 6px;
}

.sp-tool-select {
  flex: 1;
  padding: 7px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  outline: none;
  cursor: pointer;
}

.sp-tool-select:focus {
  border-color: var(--color-accent);
}

.sp-add-tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border: none;
  background: var(--color-accent);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: opacity 0.1s;
}

.sp-add-tool-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.sp-add-tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sp-all-added-hint {
  font-size: 12px;
  color: var(--color-text-tertiary);
  padding: 6px 0;
  font-style: italic;
}

.hk-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  border-radius: 8px;
  overflow: hidden;
  background: var(--color-bg-secondary);
}
.hk-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--color-border-light);
}
.hk-row:last-child {
  border-bottom: none;
}
.hk-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
