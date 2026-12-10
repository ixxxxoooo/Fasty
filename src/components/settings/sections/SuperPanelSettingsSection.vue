<!-- @author ixxxxoooo -->
<script setup lang="ts">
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
import AppSelect from '@/components/common/AppSelect.vue';
import ShortcutRecorder from '@/components/settings/ShortcutRecorder.vue';
import { useSuperPanelSettings } from './useSuperPanelSettings';

const {
  settingsStore,
  superPanelEnabled,
  superPanelMouseEnabled,
  superPanelMouseThreshold,
  superPanelMiddleClickEnabled,
  accessibilityGranted,
  accessibilityStatus,
  clearRecentSuccess,
  selectedToolToAdd,
  resetQuickToolsSuccess,
  activeQuickTools,
  availableToolsToAdd,
  availableToolSelectOptions,
  toggleSuperPanel,
  toggleSuperPanelMouse,
  toggleSuperPanelMiddleClick,
  updateMouseThreshold,
  handleRequestAccessibility,
  refreshAccessibilityStatus,
  handleOpenAccessibilitySettings,
  handleClearRecentUsage,
  updateSuperPanelOpacity,
  updateSuperPanelBlur,
  toggleSuperPanelShowRecents,
  toggleSuperPanelShowClipboard,
  moveQuickToolUp,
  moveQuickToolDown,
  removeQuickTool,
  addQuickTool,
  resetDefaultQuickTools,
  handleSetSuperPanelShortcut,
  getPluginIcon,
} = useSuperPanelSettings();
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

    <!-- 0. 总开关：关闭后快捷键 / 长按 / 中键均不再触发 -->
    <div class="setting-group">
      <div class="setting-row">
        <div class="setting-info">
          <Sparkles :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.superPanel.enabled') }}</span>
            <span class="setting-desc">{{ $t('settings.superPanel.enabledDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="superPanelEnabled"
            @change="toggleSuperPanel(($event.target as HTMLInputElement).checked)"
          >
          <span class="toggle-slider" />
        </label>
      </div>
    </div>

    <!-- 1. 唤醒与触发方式 -->
    <div v-if="superPanelEnabled" class="setting-group">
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
    <div v-if="superPanelEnabled" class="setting-group">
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
    <div v-if="superPanelEnabled" class="setting-group">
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
    <div v-if="superPanelEnabled" class="setting-group">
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
        <div class="sp-add-tool-select">
          <AppSelect
            v-model="selectedToolToAdd"
            :options="availableToolSelectOptions"
            :placeholder="$t('settings.superPanel.selectToolToAdd')"
          />
        </div>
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
@import './SuperPanelSettingsSection.css';
</style>
