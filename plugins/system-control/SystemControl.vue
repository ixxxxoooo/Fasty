<!-- @author ixxxxoooo -->
<!-- 系统控制 — 命令磁贴一键执行（危险操作二次确认）+ 命令开关管理（对齐原型） -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { SystemControlCommandDef } from './constants';
import {
  ExternalLink,
  Eye,
  FolderOpen,
  HardDrive,
  Lock,
  LogOut,
  MonitorOff,
  Moon,
  Play,
  Power,
  RotateCw,
  Trash2,
} from 'lucide-vue-next';
import { computed, inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSwitch from '@/components/common/AppSwitch.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { SYSTEM_CONTROL_COMMANDS } from './constants';

type Mode = 'run' | 'manage';

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});
const { t } = useI18n();

/** 各命令磁贴图标 */
const ICONS: Record<string, Component> = {
  screensaver: Eye,
  trash: FolderOpen,
  emptytrash: Trash2,
  logout: LogOut,
  sleep: Moon,
  sleepdisplays: MonitorOff,
  lock: Lock,
  restart: RotateCw,
  shutdown: Power,
  ejectall: HardDrive,
};

const mode = ref<Mode>('run');
const disabled = ref<Set<string>>(new Set());
const syncing = ref(false);
const pending = ref<SystemControlCommandDef | null>(null);
const lastRun = ref('');

/** 已启用的命令（执行模式仅展示已启用项） */
const enabledCommands = computed(() => SYSTEM_CONTROL_COMMANDS.filter(c => !disabled.value.has(c.code)));

/** 从 pluginData 加载开关状态 */
function loadDisabled(): void {
  const saved = Array.isArray(pluginData.disabledCommands)
    ? (pluginData.disabledCommands as unknown[]).map(String)
    : [];
  disabled.value = new Set(saved);
}

/** 持久化禁用列表并同步搜索索引 */
async function persist(): Promise<void> {
  pluginData.disabledCommands = [...disabled.value];
  syncing.value = true;
  try {
    await fasty.systemControl.sync();
  }
  catch (e: unknown) {
    logger.error('system-control', '同步搜索索引失败', e);
  }
  finally {
    syncing.value = false;
  }
}

async function setEnabled(code: string, enabled: boolean): Promise<void> {
  const next = new Set(disabled.value);
  if (enabled)
    next.delete(code);
  else next.add(code);
  disabled.value = next;
  await persist();
}

/** 执行命令（隐藏主窗口后触发） */
async function execute(cmd: SystemControlCommandDef): Promise<void> {
  try {
    await fasty.executeMainHide(cmd.code);
    lastRun.value = t(cmd.titleKey);
  }
  catch (e: unknown) {
    logger.error('system-control', `执行失败: ${cmd.code}`, e);
  }
}

/** 点击磁贴：危险操作先弹出确认 */
function onTileClick(cmd: SystemControlCommandDef): void {
  if (cmd.dangerous)
    pending.value = cmd;
  else void execute(cmd);
}

function confirmPending(): void {
  const cmd = pending.value;
  pending.value = null;
  if (cmd)
    void execute(cmd);
}

async function openAutomationSettings(): Promise<void> {
  try {
    await fasty.systemControl.openAutomationSettings();
  }
  catch (e: unknown) {
    logger.error('system-control', '打开自动化设置失败', e);
  }
}

onMounted(() => {
  loadDisabled();
  void persist();
});
</script>

<template>
  <div class="pl-root system-control">
    <div class="pl-toolbar">
      <div class="pl-seg" role="group">
        <button type="button" :class="{ on: mode === 'run' }" @click="mode = 'run'">
          {{ $t('systemControl.modeRun') }}
        </button>
        <button type="button" :class="{ on: mode === 'manage' }" @click="mode = 'manage'">
          {{ $t('systemControl.modeManage') }}
        </button>
      </div>
      <span class="pl-grow" />
      <button type="button" class="pl-btn ghost" @click="openAutomationSettings">
        {{ $t('systemControl.openAutomationSettings') }}
        <ExternalLink :size="12" />
      </button>
    </div>

    <div v-if="mode === 'run'" class="pl-pad">
      <div class="cmd-grid">
        <button
          v-for="cmd in enabledCommands"
          :key="cmd.code"
          type="button"
          class="cmd"
          :class="[`tone-${cmd.tone}`, { danger: cmd.dangerous }]"
          @click="onTileClick(cmd)"
        >
          <span class="cmd-icon"><component :is="ICONS[cmd.code]" :size="20" /></span>
          <b>{{ $t(cmd.titleKey) }}</b>
          <span class="cmd-kw">{{ cmd.keyword }}</span>
        </button>
      </div>
      <p v-if="lastRun" class="cmd-last">
        {{ $t('systemControl.lastRun', { name: lastRun }) }}
      </p>
      <p class="cmd-hint">
        {{ $t('systemControl.permissionDesc') }}
      </p>
    </div>

    <div v-else class="pl-pad">
      <div class="pl-list">
        <div
          v-for="cmd in SYSTEM_CONTROL_COMMANDS"
          :key="cmd.code"
          class="pl-item"
          :class="{ off: disabled.has(cmd.code) }"
        >
          <span class="pl-key">{{ $t(cmd.titleKey) }}</span>
          <code>{{ cmd.keyword }}</code>
          <button
            type="button"
            class="pl-ibtn"
            :disabled="disabled.has(cmd.code) || syncing"
            :title="$t('systemControl.tryRun')"
            @click="onTileClick(cmd)"
          >
            <Play :size="14" />
          </button>
          <AppSwitch :model-value="!disabled.has(cmd.code)" @update:model-value="setEnabled(cmd.code, $event)" />
        </div>
      </div>
    </div>

    <div v-if="pending" class="sc-scrim" @click.self="pending = null">
      <div class="sc-dialog" role="alertdialog">
        <h4>{{ $t('systemControl.confirmTitle', { name: $t(pending.titleKey) }) }}</h4>
        <p>{{ $t('systemControl.confirmDesc') }}</p>
        <div class="sc-acts">
          <button type="button" class="pl-btn" @click="pending = null">
            {{ $t('systemControl.cancel') }}
          </button>
          <button type="button" class="pl-btn primary" @click="confirmPending">
            {{ $t(pending.titleKey) }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.system-control {
  position: relative;
}

/* 命令磁贴网格 */
.cmd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: var(--space-5);
}
.cmd {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-10) var(--space-4) var(--space-6);
  border: none;
  border-radius: var(--radius-lg);
  background: var(--card-bg);
  box-shadow: var(--card-ring);
  color: var(--color-text-primary);
  cursor: pointer;
  transition:
    transform var(--duration-normal) var(--ease-emphasized),
    box-shadow var(--duration-normal) var(--ease-standard);
}
.cmd:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}
.cmd:active {
  transform: scale(0.97);
}
.cmd b {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}
.cmd-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--tone) 16%, transparent);
  color: var(--tone);
}
.cmd-kw {
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}
.cmd.danger .cmd-kw {
  color: var(--color-error);
}
.tone-accent {
  --tone: var(--color-accent);
}
.tone-success {
  --tone: var(--color-success);
}
.tone-warning {
  --tone: var(--color-warning);
}
.tone-error {
  --tone: var(--color-error);
}

.cmd-last,
.cmd-hint {
  margin: 0;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}

/* 管理模式：禁用项变淡 */
.pl-item.off {
  opacity: 0.5;
}

/* 危险操作确认框 */
.sc-scrim {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--color-text-primary) 28%, transparent);
}
.sc-dialog {
  width: min(320px, calc(100% - var(--space-12)));
  padding: var(--space-8);
  border-radius: var(--radius-xl);
  background: var(--color-bg-primary);
  box-shadow: var(--shadow-md);
}
.sc-dialog h4 {
  margin: 0 0 var(--space-3);
  font-size: var(--text-md);
}
.sc-dialog p {
  margin: 0 0 var(--space-8);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}
.sc-acts {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-4);
}
</style>
