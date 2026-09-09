<!-- @author ixxxxoooo -->
<!-- 系统控制管理页：命令开关 + 自动化权限引导 -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import { ExternalLink, Play } from 'lucide-vue-next';
import { computed, inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import { SYSTEM_CONTROL_COMMANDS } from './constants';

const { t } = useI18n();

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});

interface CommandRow {
  code: string
  titleKey: string
  keyword: string
  needsAutomation: boolean
  enabled: boolean
}

const rows = ref<CommandRow[]>([]);
const syncing = ref(false);

const enabledCount = computed(() => rows.value.filter(r => r.enabled).length);

/** 从 pluginData 加载开关状态 */
function loadRows() {
  const disabled = new Set<string>(
    Array.isArray(pluginData.disabledCommands) ? (pluginData.disabledCommands as unknown[]).map(String) : [],
  );
  rows.value = SYSTEM_CONTROL_COMMANDS.map(c => ({
    ...c,
    enabled: !disabled.has(c.code),
  }));
}

/** 持久化禁用列表并同步搜索索引 */
async function persist() {
  pluginData.disabledCommands = rows.value.filter(r => !r.enabled).map(r => r.code);
  syncing.value = true;
  try {
    await invoke('sync_system_control_features');
  }
  catch (e) {
    logger.error('system-control', '同步搜索索引失败', e);
  }
  finally {
    syncing.value = false;
  }
}

async function toggleEnabled(row: CommandRow, enabled: boolean) {
  row.enabled = enabled;
  await persist();
}

async function openAutomationSettings() {
  try {
    await invoke('open_automation_settings');
  }
  catch (e) {
    logger.error('system-control', '打开自动化设置失败', e);
  }
}

/** 试运行单条命令（mainHide） */
async function tryRun(row: CommandRow) {
  if (!row.enabled)
    return;
  try {
    await invoke('execute_main_hide_command', {
      pluginId: 'system-control',
      commandName: row.code,
    });
  }
  catch (e) {
    logger.error('system-control', `试运行失败: ${row.code}`, e);
  }
}

onMounted(() => {
  loadRows();
  void persist();
});
</script>

<template>
  <div class="system-control">
    <div class="header">
      <div class="header-text">
        <div class="header-title">
          {{ $t('systemControl.title') }}
        </div>
        <p class="header-desc">
          {{ $t('systemControl.permissionDesc') }}
        </p>
      </div>
      <button class="link-btn" type="button" @click="openAutomationSettings">
        {{ $t('systemControl.openAutomationSettings') }}
        <ExternalLink :size="11" />
      </button>
    </div>

    <div class="section-label">
      {{ $t('systemControl.commandsSection') }} · {{ enabledCount }}/{{ rows.length }}
    </div>

    <div class="group">
      <div v-for="row in rows" :key="row.code" class="row" :class="{ off: !row.enabled }">
        <div class="meta">
          <span class="name">{{ $t(row.titleKey) }}</span>
          <span class="kw">{{ row.keyword }}</span>
        </div>
        <button
          class="icon-btn"
          type="button"
          :disabled="!row.enabled || syncing"
          :title="$t('systemControl.tryRun')"
          @click="tryRun(row)"
        >
          <Play :size="12" />
        </button>
        <label class="switch" @click.stop>
          <input
            type="checkbox"
            :checked="row.enabled"
            :aria-label="row.enabled ? $t('systemControl.disable') : $t('systemControl.enable')"
            @change="toggleEnabled(row, ($event.target as HTMLInputElement).checked)"
          >
          <span class="switch-track" />
        </label>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './SystemControl.css';
</style>
