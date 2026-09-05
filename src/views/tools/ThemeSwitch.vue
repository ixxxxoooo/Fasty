<!-- @author ygw -->
<!-- 深色与浅色模式切换 — 一键切换 macOS 系统外观模式 -->
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { Sun, Moon, Monitor, Check } from 'lucide-vue-next';
import { logger } from '@/utils/logger';

type Theme = 'light' | 'dark' | 'auto';

const current = ref<Theme>('auto');
const switching = ref(false);

const themes: { key: Theme; icon: any; label: string; desc: string }[] = [
  { key: 'light', icon: Sun, label: '浅色模式', desc: '始终使用浅色外观' },
  { key: 'dark', icon: Moon, label: '深色模式', desc: '始终使用深色外观' },
  { key: 'auto', icon: Monitor, label: '跟随系统', desc: '根据系统设置自动切换' },
];

/**
 * 获取当前系统外观模式
 * 通过 defaults read 命令读取 AppleInterfaceStyle
 */
async function detectCurrent() {
  try {
    const result = await invoke<{ stdout: string; stderr: string; exit_code: number | null }>('exec_command', {
      cmd: 'defaults',
      args: ['read', '-g', 'AppleInterfaceStyle'],
    });
    const trimmed = result.stdout.trim().toLowerCase();
    if (trimmed === 'dark') current.value = 'dark';
    else current.value = 'light';
  } catch {
    current.value = 'light';
  }
}

/**
 * 切换系统外观模式
 * 使用 osascript 调用 AppleScript 设置系统偏好
 */
async function switchTheme(theme: Theme) {
  if (switching.value || theme === current.value) return;
  switching.value = true;
  try {
    let script = '';
    if (theme === 'dark') {
      script = 'tell application "System Events" to tell appearance preferences to set dark mode to true';
    } else if (theme === 'light') {
      script = 'tell application "System Events" to tell appearance preferences to set dark mode to false';
    } else {
      script = 'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode';
    }
    await invoke('exec_command', { cmd: 'osascript', args: ['-e', script] });
    current.value = theme === 'auto' ? (current.value === 'dark' ? 'light' : 'dark') : theme;
  } catch (e) {
    logger.error('theme-switch', '切换主题失败', e);
  } finally {
    switching.value = false;
  }
}

onMounted(() => void detectCurrent());
</script>

<template>
  <div class="theme-switch">
    <div class="theme-list">
      <button
        v-for="t in themes" :key="t.key"
        :class="['theme-card', { active: current === t.key }]"
        @click="switchTheme(t.key)"
        :disabled="switching"
      >
        <div class="card-icon" :class="t.key">
          <component :is="t.icon" :size="28" />
        </div>
        <div class="card-info">
          <span class="card-label">{{ t.label }}</span>
          <span class="card-desc">{{ t.desc }}</span>
        </div>
        <Check v-if="current === t.key" :size="16" class="card-check" />
      </button>
    </div>
    <p class="tip">提示：切换后可能需要几秒钟生效</p>
  </div>
</template>

<style scoped>
.theme-switch {
  padding: 16px;
  height: 100%;
  overflow-y: auto;
  box-sizing: border-box;
}
.theme-list { display: flex; flex-direction: column; gap: 8px; }
.theme-card {
  display: flex; align-items: center; gap: 14px;
  padding: 14px 16px; border: 1.5px solid var(--color-border);
  border-radius: var(--radius-lg); background: var(--color-bg-primary);
  cursor: pointer; transition: all 0.15s; text-align: left;
}
.theme-card:hover:not(:disabled) { border-color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 4%, var(--color-bg-primary)); }
.theme-card.active { border-color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary)); }
.theme-card:disabled { opacity: 0.5; cursor: wait; }
.card-icon { width: 48px; height: 48px; border-radius: var(--radius-md); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.card-icon.light { background: linear-gradient(135deg, #fff8e1, #ffe082); color: #f57f17; }
.card-icon.dark { background: linear-gradient(135deg, #263238, #37474f); color: #b0bec5; }
.card-icon.auto { background: linear-gradient(135deg, #e3f2fd, #90caf9); color: #1565c0; }
.card-info { flex: 1; display: flex; flex-direction: column; gap: 2px; }
.card-label { font-size: 14px; font-weight: 600; color: var(--color-text-primary); }
.card-desc { font-size: 11px; color: var(--color-text-tertiary); }
.card-check { color: var(--color-accent); flex-shrink: 0; }
.tip { margin-top: 12px; font-size: 10px; color: var(--color-text-tertiary); text-align: center; }
</style>
