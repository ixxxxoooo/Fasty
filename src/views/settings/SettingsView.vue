<!-- @author ygw -->
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowLeft } from 'lucide-vue-next';
import { useSettingsStore, type ThemeMode } from '@/stores/settings';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';

const router = useRouter();
const settingsStore = useSettingsStore();

/** 当前选中的设置分类 */
const activeSection = ref('general');

/** 设置分类列表 */
const sections = [
  { id: 'general', label: '通用', icon: '⚙️' },
  { id: 'appearance', label: '外观', icon: '🎨' },
  { id: 'shortcuts', label: '快捷键', icon: '⌨️' },
  { id: 'clipboard', label: '剪贴板', icon: '📋' },
];

/** 全局快捷键列表（只读展示） */
const shortcuts = [
  { action: '打开 Launcher', keys: formatShortcut('meta+space') },
  { action: '操作面板', keys: formatShortcut('meta+k') },
  { action: '打开设置', keys: formatShortcut('meta+,') },
  { action: '关闭窗口', keys: 'Esc' },
];

/** 返回 Launcher */
function goBack() {
  router.push('/');
}

/**
 * 更新主题设置
 * @param theme 主题模式
 */
async function updateTheme(theme: ThemeMode) {
  await settingsStore.updateSetting('theme', theme);
}

/**
 * 更新语言设置
 * @param lang 语言代码
 */
async function updateLanguage(lang: string) {
  await settingsStore.updateSetting('language', lang);
}

/** Esc 返回 — 在输入框中也生效 */
useKeyboard([
  {
    key: 'Escape',
    handler: () => goBack(),
    fireInInput: true,
  },
]);

onMounted(() => {
  settingsStore.loadSettings();
});
</script>

<template>
  <div class="settings-view">
    <header class="settings-header">
      <button class="back-btn" @click="goBack">
        <ArrowLeft :size="16" />
        <span>返回</span>
      </button>
      <h1 class="settings-title">设置</h1>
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
          <span class="nav-icon">{{ section.icon }}</span>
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
                @change="settingsStore.updateSetting('compact_mode', ($event.target as HTMLInputElement).checked ? 'true' : 'false')"
              />
              <span class="toggle-slider" />
            </label>
          </div>
        </section>

        <!-- 快捷键设置 -->
        <section v-if="activeSection === 'shortcuts'" class="settings-section">
          <h2 class="section-title">快捷键</h2>
          <p class="section-desc">全局快捷键（当前版本仅支持查看）</p>

          <ul class="shortcut-list">
            <li
              v-for="shortcut in shortcuts"
              :key="shortcut.action"
              class="shortcut-item"
            >
              <span class="shortcut-action">{{ shortcut.action }}</span>
              <kbd class="shortcut-keys">{{ shortcut.keys }}</kbd>
            </li>
          </ul>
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
                @change="settingsStore.updateSetting('clipboard_enabled', ($event.target as HTMLInputElement).checked ? 'true' : 'false')"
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
              @change="settingsStore.updateSetting('clipboard_limit', ($event.target as HTMLSelectElement).value)"
            >
              <option :value="25">25 条</option>
              <option :value="50">50 条</option>
              <option :value="100">100 条</option>
              <option :value="200">200 条</option>
            </select>
          </div>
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
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.back-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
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
  font-size: 15px;
  font-weight: 600;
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
  font-size: 14px;
}

.settings-content {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
}

.settings-section {
  max-width: 560px;
}

.section-title {
  font-size: 20px;
  font-weight: 600;
  margin-bottom: 4px;
}

.section-desc {
  font-size: 13px;
  color: var(--color-text-tertiary);
  margin-bottom: 20px;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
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

.shortcut-action {
  font-size: 14px;
}

.shortcut-keys {
  padding: 4px 8px;
  font-size: 12px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
}
</style>
