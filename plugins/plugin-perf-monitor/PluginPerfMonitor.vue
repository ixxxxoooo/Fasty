<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { PerfTab, PluginPerfSnapshot } from './types';
import { Activity, AppWindow, Cpu, Gauge, Loader2, MemoryStick, Puzzle, RefreshCw, Timer, X } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import {
  filterPlugins,
  formatBytes,
  formatCpu,
  formatRunTime,
  isWebKitHelperProcess,
  totalOpenWindows,
  usageTone,
} from './perfUtils';
import { closePerfWindow, fetchPerfSnapshot } from './pluginPerfApi';

const { t } = useI18n();

const snapshot = ref<PluginPerfSnapshot | null>(null);
const loading = ref(false);
const closingLabel = ref<string | null>(null);
const autoRefresh = ref(true);
const statusFilter = ref('all');
const activeTab = ref<PerfTab>('plugins');
let timer: ReturnType<typeof setInterval> | null = null;

const tabs = computed(() => [
  { key: 'plugins' as const, label: t('pluginPerf.tabPlugins'), icon: Puzzle },
  { key: 'windows' as const, label: t('pluginPerf.tabWindows'), icon: AppWindow },
  { key: 'processes' as const, label: t('pluginPerf.tabProcesses'), icon: Activity },
  { key: 'tasks' as const, label: t('pluginPerf.tabTasks'), icon: Timer },
]);

const filteredPlugins = computed(() => {
  if (!snapshot.value)
    return [];
  return filterPlugins(snapshot.value.plugins, statusFilter.value);
});

const lastUpdatedText = computed(() => {
  if (!snapshot.value?.collected_at)
    return '—';
  return new Date(snapshot.value.collected_at).toLocaleTimeString();
});

const webkitMemoryTotal = computed(() => {
  if (!snapshot.value)
    return 0;
  return snapshot.value.fasty_processes
    .filter(p => isWebKitHelperProcess(p.name, p.exe))
    .reduce((sum, p) => sum + p.memory, 0);
});

async function loadSnapshot(showSpinner = false) {
  if (showSpinner)
    loading.value = true;
  try {
    snapshot.value = await fetchPerfSnapshot();
  }
  catch (e) {
    logger.error('plugin-perf-monitor', '获取性能快照失败', e);
  }
  finally {
    loading.value = false;
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'active':
      return t('pluginPerf.statusActive');
    case 'background':
      return t('pluginPerf.statusBackground');
    case 'idle':
      return t('pluginPerf.statusIdle');
    case 'disabled':
      return t('pluginPerf.statusDisabled');
    default:
      return status;
  }
}

function kindLabel(kind: string): string {
  const map: Record<string, string> = {
    'launcher': t('pluginPerf.kindLauncher'),
    'detach': t('pluginPerf.kindDetach'),
    'browser': t('pluginPerf.kindBrowser'),
    'ubrowser': t('pluginPerf.kindBrowser'),
    'oauth': t('pluginPerf.kindOauth'),
    'popup': t('pluginPerf.kindPopup'),
    'super-panel': t('pluginPerf.kindSuperPanel'),
    'screenshot': t('pluginPerf.kindScreenshot'),
    'other': t('pluginPerf.kindOther'),
  };
  return map[kind] || kind;
}

async function handleCloseWindow(label: string) {
  if (!label || closingLabel.value)
    return;
  closingLabel.value = label;
  try {
    await closePerfWindow(label);
    await loadSnapshot(false);
  }
  catch (e) {
    logger.error('plugin-perf-monitor', `关闭窗口失败: ${label}`, e);
  }
  finally {
    closingLabel.value = null;
  }
}

function startTimer() {
  stopTimer();
  if (!autoRefresh.value)
    return;
  timer = setInterval(() => {
    void loadSnapshot(false);
  }, 3000);
}

function stopTimer() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function toggleAutoRefresh() {
  autoRefresh.value = !autoRefresh.value;
  startTimer();
}

onMounted(async () => {
  // 明确不启用标题栏子输入框（fasty.setSubInput）
  await loadSnapshot(true);
  startTimer();
});

onUnmounted(() => {
  stopTimer();
});
</script>

<template>
  <div class="perf-root">
    <header class="perf-header">
      <div class="brand">
        <div class="brand-icon">
          <Gauge :size="18" />
        </div>
        <div>
          <h1>{{ $t('pluginPerf.title') }}</h1>
          <p>{{ $t('pluginPerf.subtitle') }}</p>
        </div>
      </div>
      <div class="header-actions">
        <span class="updated">{{ $t('pluginPerf.updatedAt') }} {{ lastUpdatedText }}</span>
        <button class="ghost-btn" :class="{ on: autoRefresh }" @click="toggleAutoRefresh">
          {{ autoRefresh ? $t('pluginPerf.autoOn') : $t('pluginPerf.autoOff') }}
        </button>
        <button class="ghost-btn" :disabled="loading" @click="loadSnapshot(true)">
          <RefreshCw :size="14" :class="{ spin: loading }" />
          {{ $t('pluginPerf.refresh') }}
        </button>
      </div>
    </header>

    <div v-if="loading && !snapshot" class="loading-pane">
      <Loader2 :size="22" class="spin" />
      <span>{{ $t('pluginPerf.loading') }}</span>
    </div>

    <template v-else-if="snapshot">
      <!-- 概览卡片 -->
      <section class="stats-grid">
        <article class="stat-card">
          <div class="stat-top">
            <Cpu :size="14" />
            <span>{{ $t('pluginPerf.fastyCpu') }}</span>
          </div>
          <strong :class="`tone-${usageTone(snapshot.host.fasty_cpu)}`">
            {{ formatCpu(snapshot.host.fasty_cpu) }}
          </strong>
          <small>{{ $t('pluginPerf.systemCpu') }} {{ formatCpu(snapshot.host.system_cpu) }}</small>
        </article>
        <article class="stat-card">
          <div class="stat-top">
            <MemoryStick :size="14" />
            <span>{{ $t('pluginPerf.fastyMem') }}</span>
          </div>
          <strong>{{ formatBytes(snapshot.host.fasty_memory) }}</strong>
          <small>
            {{ $t('pluginPerf.systemMem') }}
            {{ formatBytes(snapshot.host.system_memory_used) }}
            / {{ formatBytes(snapshot.host.system_memory_total) }} ({{
              snapshot.host.system_memory_percent.toFixed(1)
            }}%)
          </small>
        </article>
        <article class="stat-card">
          <div class="stat-top">
            <AppWindow :size="14" />
            <span>{{ $t('pluginPerf.windows') }}</span>
          </div>
          <strong>{{ snapshot.host.visible_window_count }}/{{ snapshot.host.window_count }}</strong>
          <small>{{
            $t('pluginPerf.browserCount', { n: snapshot.host.browser_count ?? snapshot.host.ubrowser_count ?? 0 })
          }}</small>
        </article>
        <article class="stat-card">
          <div class="stat-top">
            <Puzzle :size="14" />
            <span>{{ $t('pluginPerf.plugins') }}</span>
          </div>
          <strong>{{ snapshot.host.plugin_active }}/{{ snapshot.host.plugin_enabled }}</strong>
          <small>{{ $t('pluginPerf.pluginTotal', { n: snapshot.host.plugin_total }) }}</small>
        </article>
      </section>

      <p class="hint">
        {{ $t('pluginPerf.sharedProcessHint') }}
      </p>
      <p v-if="webkitMemoryTotal > 0" class="hint soft">
        {{ $t('pluginPerf.webkitHelperHint', { mem: formatBytes(webkitMemoryTotal) }) }}
      </p>

      <!-- Tab 栏 -->
      <div class="tabs-bar">
        <nav class="tabs">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            class="tab"
            :class="{ active: activeTab === tab.key }"
            @click="activeTab = tab.key"
          >
            <component :is="tab.icon" :size="13" />
            {{ tab.label }}
          </button>
        </nav>

        <div v-if="activeTab === 'plugins'" class="tab-extra">
          <select v-model="statusFilter" class="filter">
            <option value="all">
              {{ $t('pluginPerf.filterAll') }}
            </option>
            <option value="active">
              {{ $t('pluginPerf.statusActive') }}
            </option>
            <option value="background">
              {{ $t('pluginPerf.statusBackground') }}
            </option>
            <option value="idle">
              {{ $t('pluginPerf.statusIdle') }}
            </option>
            <option value="disabled">
              {{ $t('pluginPerf.statusDisabled') }}
            </option>
          </select>
        </div>
      </div>

      <!-- 插件表 -->
      <section v-if="activeTab === 'plugins'" class="panel">
        <div class="table-wrap data-selectable">
          <table>
            <thead>
              <tr>
                <th>{{ $t('pluginPerf.colPlugin') }}</th>
                <th>{{ $t('pluginPerf.colStatus') }}</th>
                <th>{{ $t('pluginPerf.colWindows') }}</th>
                <th>{{ $t('pluginPerf.colFeatures') }}</th>
                <th>{{ $t('pluginPerf.colPerms') }}</th>
                <th>{{ $t('pluginPerf.colType') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in filteredPlugins" :key="row.id">
                <td>
                  <div class="plugin-cell">
                    <component :is="getPluginIconComponent(row.icon || 'puzzle')" :size="16" />
                    <div>
                      <div class="name">
                        {{ row.name }}
                      </div>
                      <div class="meta">
                        {{ row.id }} · v{{ row.version }}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="badge" :class="row.runtime_status">{{ statusLabel(row.runtime_status) }}</span>
                </td>
                <td>
                  <span v-if="totalOpenWindows(row) > 0">
                    {{ totalOpenWindows(row) }}
                    <small v-if="row.browser_window_count || row.ubrowser_window_count">({{ $t('pluginPerf.browserShort') }}
                      {{ row.browser_window_count ?? row.ubrowser_window_count }})</small>
                  </span>
                  <span v-else class="muted">0</span>
                </td>
                <td>{{ row.feature_count }}</td>
                <td>{{ row.permission_count }}</td>
                <td>
                  <span class="chip">{{ row.is_builtin ? $t('pluginPerf.builtin') : $t('pluginPerf.external') }}</span>
                  <span class="chip soft">{{ row.category }}</span>
                </td>
              </tr>
              <tr v-if="filteredPlugins.length === 0">
                <td colspan="6" class="empty">
                  {{ $t('pluginPerf.empty') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 窗口表 -->
      <section v-else-if="activeTab === 'windows'" class="panel">
        <div class="table-wrap data-selectable">
          <table>
            <thead>
              <tr>
                <th>{{ $t('pluginPerf.colKind') }}</th>
                <th>{{ $t('pluginPerf.colTitle') }}</th>
                <th>{{ $t('pluginPerf.colSize') }}</th>
                <th>{{ $t('pluginPerf.colMemory') }}</th>
                <th>{{ $t('pluginPerf.colFlags') }}</th>
                <th>{{ $t('pluginPerf.colAction') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="win in snapshot.windows" :key="win.label">
                <td>
                  <span class="badge idle">{{ kindLabel(win.kind) }}</span>
                </td>
                <td>
                  <div class="name">
                    {{ win.display_name || win.title || '—' }}
                  </div>
                  <div class="meta mono">
                    {{ win.label }}
                  </div>
                  <div v-if="win.plugin_id || win.url" class="meta">
                    <span v-if="win.plugin_id">{{ win.plugin_id }}</span>
                    <span v-if="win.url"> · {{ win.url }}</span>
                  </div>
                </td>
                <td>{{ Math.round(win.width) }}×{{ Math.round(win.height) }}</td>
                <td>
                  <span class="muted" :title="$t('pluginPerf.perWindowMemHint')">
                    {{ $t('pluginPerf.sharedMem') }}
                  </span>
                </td>
                <td>
                  <span v-if="win.visible" class="chip">{{ $t('pluginPerf.visible') }}</span>
                  <span v-if="win.focused" class="chip soft">{{ $t('pluginPerf.focused') }}</span>
                  <span v-if="win.always_on_top" class="chip soft">{{ $t('pluginPerf.pinned') }}</span>
                </td>
                <td>
                  <button
                    v-if="win.closable"
                    class="close-btn"
                    :disabled="closingLabel === win.label"
                    :title="$t('pluginPerf.closeWindow')"
                    @click="handleCloseWindow(win.label)"
                  >
                    <X :size="13" />
                    {{ closingLabel === win.label ? $t('pluginPerf.closing') : $t('pluginPerf.close') }}
                  </button>
                  <span v-else class="muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 进程表 -->
      <section v-else-if="activeTab === 'processes'" class="panel">
        <div class="table-wrap data-selectable">
          <table>
            <thead>
              <tr>
                <th>PID</th>
                <th>{{ $t('pluginPerf.colName') }}</th>
                <th>CPU</th>
                <th>{{ $t('pluginPerf.colMemory') }}</th>
                <th>{{ $t('pluginPerf.colRunTime') }}</th>
                <th>{{ $t('pluginPerf.colExe') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="proc in snapshot.fasty_processes" :key="proc.pid">
                <td class="mono">
                  {{ proc.pid }}
                </td>
                <td>
                  {{ proc.name }}
                  <span v-if="isWebKitHelperProcess(proc.name, proc.exe)" class="chip soft">WebKit</span>
                </td>
                <td :class="`tone-${usageTone(proc.cpu_usage)}`">
                  {{ formatCpu(proc.cpu_usage) }}
                </td>
                <td>{{ formatBytes(proc.memory) }}</td>
                <td>{{ formatRunTime(proc.run_time) }}</td>
                <td class="mono path">
                  {{ proc.exe || '—' }}
                </td>
              </tr>
              <tr v-if="snapshot.fasty_processes.length === 0">
                <td colspan="6" class="empty">
                  {{ $t('pluginPerf.empty') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 后台任务 -->
      <section v-else class="panel">
        <div class="table-wrap data-selectable">
          <table>
            <thead>
              <tr>
                <th>{{ $t('pluginPerf.colPlugin') }}</th>
                <th>{{ $t('pluginPerf.colTask') }}</th>
                <th>{{ $t('pluginPerf.colStatus') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(task, idx) in snapshot.background_tasks" :key="`${task.plugin_id}-${task.task_name}-${idx}`">
                <td class="mono">
                  {{ task.plugin_id }}
                </td>
                <td>{{ task.task_name }}</td>
                <td>
                  <span class="badge" :class="task.running ? 'active' : 'idle'">
                    {{ task.running ? $t('pluginPerf.taskRunning') : $t('pluginPerf.taskIdle') }}
                  </span>
                </td>
              </tr>
              <tr v-if="snapshot.background_tasks.length === 0">
                <td colspan="3" class="empty">
                  {{ $t('pluginPerf.noTasks') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.perf-root {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  box-sizing: border-box;
  overflow: hidden;
  user-select: none;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
}

.perf-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  color: var(--color-accent);
  border: 1px solid color-mix(in srgb, var(--color-accent) 24%, transparent);
}

.brand h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}

.brand p {
  margin: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.updated {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.ghost-btn.on {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
}

.ghost-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.stat-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: 12px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-top {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.stat-card strong {
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.stat-card small {
  font-size: 10.5px;
  color: var(--color-text-tertiary);
  line-height: 1.35;
}

.hint {
  margin: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
  line-height: 1.4;
}

.hint.soft {
  margin-top: -6px;
}

.tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 28px;
}

.tabs {
  display: flex;
  gap: 6px;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.tab.active {
  background: var(--color-bg-secondary);
  border-color: var(--color-border);
  color: var(--color-text-primary);
}

.tab-extra {
  display: flex;
  align-items: center;
  gap: 8px;
}

.panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.filter {
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 8px;
  outline: none;
  cursor: pointer;
}

.table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--color-border-light);
  border-radius: 12px;
  background: var(--color-bg-secondary);
}

.data-selectable {
  user-select: text;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

th,
td {
  padding: 8px 10px;
  text-align: left;
  border-bottom: 1px solid var(--color-border-light);
  vertical-align: middle;
}

th {
  position: sticky;
  top: 0;
  background: var(--color-bg-secondary);
  color: var(--color-text-tertiary);
  font-weight: 600;
  font-size: 11px;
  z-index: 1;
}

.plugin-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.name {
  font-weight: 560;
}

.meta,
.muted {
  color: var(--color-text-tertiary);
  font-size: 10.5px;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}

.path {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.badge {
  display: inline-flex;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 560;
}

.badge.active {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}

.badge.background {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
}

.badge.idle {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}

.badge.disabled {
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
}

.chip {
  display: inline-flex;
  margin-right: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}

.chip.soft {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}

.close-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, #ef4444 35%, transparent);
  background: rgba(239, 68, 68, 0.08);
  color: #ef4444;
  font-size: 11px;
  cursor: pointer;
}

.close-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.tone-ok {
  color: var(--color-text-primary);
}
.tone-warn {
  color: #f59e0b;
}
.tone-danger {
  color: #ef4444;
}

.empty {
  text-align: center;
  color: var(--color-text-tertiary);
  padding: 24px 10px !important;
}

.loading-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-text-tertiary);
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 720px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
