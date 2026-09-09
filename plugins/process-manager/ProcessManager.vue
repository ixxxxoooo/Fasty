<!-- @author ixxxxoooo -->
<!-- 进程管理 — 查看/搜索/排序/终止系统进程 -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import { Activity, ArrowUpDown, Bell, Cpu, Loader2, MemoryStick, RefreshCw, XCircle } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

/** 高 CPU 告警阈值 */
const cpuAlertThreshold = ref(80);
/** 已告警的进程 PID（避免重复通知） */
const alertedPids = new Set<number>();

interface ProcessInfo {
  pid: number
  name: string
  cpu_usage: number
  memory: number
  status: string
  exe: string
  run_time: number
  user: string
}

const processes = ref<ProcessInfo[]>([]);
const searchQuery = ref('');
/** 当前排序列 */
const sortField = ref<'pid' | 'name' | 'cpu' | 'memory' | 'user' | 'run_time'>('cpu');
/** 排序方向 */
const sortDir = ref<'asc' | 'desc'>('desc');
/** 仅首次加载显示全屏 loading */
const isInitialLoading = ref(false);
const killingPid = ref<number | null>(null);
const autoRefresh = ref(true);
/** 虚拟列表：默认渲染行数 */
const visibleCount = ref(80);
const listRef = ref<HTMLElement | null>(null);
let refreshTimer: ReturnType<typeof setInterval> | null = null;
/** 子输入框监听取消函数 */
let subInputUnlisten: (() => void) | null = null;

watch(searchQuery, (v) => {
  pluginData.content = v;
});

/** 过滤后的进程列表 */
const filteredProcesses = computed(() => {
  const q = searchQuery.value.toLowerCase().trim();
  let list = processes.value;
  if (q) {
    list = list.filter(
      p =>
        p.name.toLowerCase().includes(q)
        || String(p.pid).includes(q)
        || p.exe.toLowerCase().includes(q)
        || p.user.toLowerCase().includes(q),
    );
  }
  // 前端列排序（升/降序）
  const f = sortField.value;
  const mult = sortDir.value === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    switch (f) {
      case 'pid':
        return (a.pid - b.pid) * mult;
      case 'cpu':
        return (a.cpu_usage - b.cpu_usage) * mult;
      case 'memory':
        return (a.memory - b.memory) * mult;
      case 'name':
        return a.name.localeCompare(b.name) * mult;
      case 'user':
        return (a.user || '').localeCompare(b.user || '') * mult;
      case 'run_time':
        return (a.run_time - b.run_time) * mult;
      default:
        return 0;
    }
  });
});

/** 实际渲染的进程子集（简易虚拟化） */
const visibleProcesses = computed(() => filteredProcesses.value.slice(0, visibleCount.value));

/** 是否还有更多可加载 */
const hasMore = computed(() => visibleCount.value < filteredProcesses.value.length);

/** 搜索变化时重置可见行数 */
watch(searchQuery, () => {
  visibleCount.value = 80;
});

/** 加载进程列表（全量拉取，前端排序） */
async function loadProcesses(isFirst = false) {
  if (isFirst)
    isInitialLoading.value = true;
  try {
    processes.value = await invoke<ProcessInfo[]>('get_processes', {
      limit: 1000,
    });
    // 检查高 CPU 进程告警
    checkCpuAlerts();
  }
  catch (e) {
    logger.error('process-manager', '获取进程列表失败', e);
  }
  finally {
    if (isFirst)
      isInitialLoading.value = false;
  }
}

/** 滚动加载更多行 */
function onListScroll() {
  const el = listRef.value;
  if (!el || !hasMore.value)
    return;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) {
    visibleCount.value = Math.min(visibleCount.value + 40, filteredProcesses.value.length);
  }
}

/** 终止进程 */
async function handleKillProcess(pid: number, name: string) {
  if (!confirm(t('processManager.killConfirm', { name, pid })))
    return;
  killingPid.value = pid;
  try {
    const msg = await fasty.killProcess(pid);
    logger.info('process-manager', msg);
    // 乐观移除，避免刷新延迟造成“没杀掉”的错觉
    processes.value = processes.value.filter(p => p.pid !== pid);
    await loadProcesses();
    // 若刷新后仍在列表中，提示用户可能被守护进程拉起
    if (processes.value.some(p => p.pid === pid)) {
      alert(t('processManager.killStillAlive', { name, pid }));
    }
  }
  catch (e: unknown) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    logger.error('process-manager', `终止进程失败: ${errorMessage}`);
    alert(t('processManager.killFailed', { error: errorMessage }));
    await loadProcesses();
  }
  finally {
    killingPid.value = null;
  }
}

/** 切换列排序（再次点击同列切换升降序） */
function toggleSort(field: typeof sortField.value) {
  if (sortField.value === field) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  }
  else {
    sortField.value = field;
    // 数值列默认降序，文本列默认升序
    sortDir.value = field === 'cpu' || field === 'memory' || field === 'run_time' ? 'desc' : 'asc';
  }
  visibleCount.value = 80;
}

/** 格式化字节 */
function formatBytes(bytes: number): string {
  if (bytes === 0)
    return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`;
}

/** 格式化运行时间 */
function formatRuntime(secs: number): string {
  if (secs < 60)
    return `${secs}s`;
  if (secs < 3600)
    return `${Math.floor(secs / 60)}m`;
  if (secs < 86400)
    return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`;
  return `${Math.floor(secs / 86400)}d`;
}

/** CPU 使用率颜色 */
function cpuColor(usage: number): string {
  if (usage > 80)
    return 'var(--color-error)';
  if (usage > 50)
    return 'var(--color-warning)';
  if (usage > 10)
    return 'var(--color-accent)';
  return 'var(--color-text-primary)';
}

/** 内存颜色 */
function memColor(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb > 1024)
    return 'var(--color-error)';
  if (mb > 500)
    return 'var(--color-warning)';
  return 'var(--color-text-primary)';
}

/** 页面可见时才自动刷新 */
function tickRefresh() {
  if (!autoRefresh.value)
    return;
  if (document.visibilityState !== 'visible')
    return;
  void loadProcesses();
}

/** 检查高 CPU 进程并发送通知 */
function checkCpuAlerts() {
  for (const proc of processes.value) {
    if (proc.cpu_usage >= cpuAlertThreshold.value && !alertedPids.has(proc.pid)) {
      alertedPids.add(proc.pid);
      fasty
        .showNotificationWithId(
          t('processManager.cpuAlert') ?? '⚠️ 高 CPU 占用',
          `${proc.name} (PID: ${proc.pid}) CPU ${proc.cpu_usage.toFixed(1)}%`,
          `proc-alert-${proc.pid}`,
        )
        .catch(() => {});
    }
  }
  // 清理已结束的进程 PID
  const currentPids = new Set(processes.value.map(p => p.pid));
  for (const pid of alertedPids) {
    if (!currentPids.has(pid))
      alertedPids.delete(pid);
  }
}

onMounted(async () => {
  if (pluginData.content)
    searchQuery.value = pluginData.content;

  subInputUnlisten = await fasty.setSubInput(
    ({ text }) => {
      searchQuery.value = text;
    },
    t('processManager.searchPlaceholder'),
    true,
  );

  if (pluginData.content) {
    await fasty.setSubInputValue(pluginData.content);
  }

  await loadProcesses(true);
  refreshTimer = setInterval(tickRefresh, 8000);
});

onUnmounted(() => {
  if (subInputUnlisten)
    subInputUnlisten();
  void fasty.removeSubInput();
  if (refreshTimer)
    clearInterval(refreshTimer);
});
</script>

<template>
  <div class="process-manager">
    <!-- 工具栏 -->
    <div class="toolbar">
      <div class="sort-group">
        <button
          class="sort-btn" :class="[{ active: sortField === 'cpu' }]"
          :title="$t('processManager.sortByCpu')"
          @click="toggleSort('cpu')"
        >
          <Cpu :size="12" /> {{ $t('processManager.cpu') }}
        </button>
        <button
          class="sort-btn" :class="[{ active: sortField === 'memory' }]"
          :title="$t('processManager.sortByMemory')"
          @click="toggleSort('memory')"
        >
          <MemoryStick :size="12" /> {{ $t('processManager.memory') }}
        </button>
        <button
          class="sort-btn" :class="[{ active: sortField === 'name' }]"
          :title="$t('processManager.sortByName')"
          @click="toggleSort('name')"
        >
          <ArrowUpDown :size="12" /> {{ $t('processManager.name') }}
        </button>
      </div>
      <label class="auto-refresh-toggle">
        <input v-model="autoRefresh" type="checkbox">
        <span>{{ $t('processManager.autoRefresh') }}</span>
      </label>
      <label class="auto-refresh-toggle" :title="$t('processManager.cpuAlertThreshold') ?? 'CPU 告警阈值'">
        <Bell :size="12" />
        <input v-model.number="cpuAlertThreshold" type="number" min="50" max="100" class="threshold-input">
        <span>%</span>
      </label>
      <button class="refresh-btn" :title="$t('processManager.refresh')" @click="loadProcesses()">
        <RefreshCw :size="13" />
      </button>
    </div>

    <!-- 统计栏 -->
    <div class="stats-bar">
      <span class="stat-item">
        <Activity :size="12" />
        {{ $t('processManager.total', { n: filteredProcesses.length }) }}
        <template v-if="hasMore"> · {{ $t('processManager.showing', { n: visibleProcesses.length }) }}</template>
      </span>
    </div>

    <!-- 进程列表 -->
    <div v-if="!isInitialLoading" ref="listRef" class="process-list" @scroll="onListScroll">
      <table class="proc-table">
        <thead>
          <tr>
            <th class="col-pid" :class="{ sorted: sortField === 'pid' }" @click="toggleSort('pid')">
              <span class="th-label">{{ $t('processManager.pid') }}</span>
              <span v-if="sortField === 'pid'" class="sort-ind">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
            </th>
            <th class="col-name" :class="{ sorted: sortField === 'name' }" @click="toggleSort('name')">
              <span class="th-label">{{ $t('processManager.processName') }}</span>
              <span v-if="sortField === 'name'" class="sort-ind">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
            </th>
            <th class="col-cpu" :class="{ sorted: sortField === 'cpu' }" @click="toggleSort('cpu')">
              <span class="th-label">{{ $t('processManager.cpu') }}</span>
              <span v-if="sortField === 'cpu'" class="sort-ind">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
            </th>
            <th class="col-mem" :class="{ sorted: sortField === 'memory' }" @click="toggleSort('memory')">
              <span class="th-label">{{ $t('processManager.memory') }}</span>
              <span v-if="sortField === 'memory'" class="sort-ind">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
            </th>
            <th class="col-user" :class="{ sorted: sortField === 'user' }" @click="toggleSort('user')">
              <span class="th-label">{{ $t('processManager.user') }}</span>
              <span v-if="sortField === 'user'" class="sort-ind">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
            </th>
            <th class="col-time" :class="{ sorted: sortField === 'run_time' }" @click="toggleSort('run_time')">
              <span class="th-label">{{ $t('processManager.runtime') }}</span>
              <span v-if="sortField === 'run_time'" class="sort-ind">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
            </th>
            <th class="col-action" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="proc in visibleProcesses" :key="proc.pid" class="proc-row">
            <td class="mono pid-cell">
              {{ proc.pid }}
            </td>
            <td class="name-cell" :title="proc.exe || proc.name">
              <span class="proc-name">{{ proc.name }}</span>
            </td>
            <td class="mono" :style="{ color: cpuColor(proc.cpu_usage) }">
              {{ proc.cpu_usage > 0 ? `${proc.cpu_usage.toFixed(1)}%` : '—' }}
            </td>
            <td class="mono" :style="{ color: memColor(proc.memory) }">
              {{ formatBytes(proc.memory) }}
            </td>
            <td class="user-cell">
              {{ proc.user || '—' }}
            </td>
            <td class="mono time-cell">
              {{ formatRuntime(proc.run_time) }}
            </td>
            <td class="action-cell">
              <button
                class="kill-btn"
                :disabled="killingPid === proc.pid"
                :title="$t('processManager.killProcess')"
                @click.stop="handleKillProcess(proc.pid, proc.name)"
              >
                <Loader2 v-if="killingPid === proc.pid" :size="12" class="spin" />
                <XCircle v-else :size="12" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="hasMore" class="load-more-hint">
        {{ $t('processManager.loadMore') }}
      </div>
    </div>

    <div v-else class="loading-state">
      <Loader2 :size="20" class="spin" /> {{ $t('common.loading') }}
    </div>
  </div>
</template>

<style scoped>
.process-manager {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.sort-group {
  display: flex;
  gap: 2px;
  flex: 1;
}
.sort-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px 8px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.sort-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.sort-btn.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}
.auto-refresh-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  cursor: pointer;
  white-space: nowrap;
}
.auto-refresh-toggle input {
  accent-color: var(--color-accent);
}
.threshold-input {
  width: 36px;
  padding: 1px 2px;
  border: 1px solid var(--color-border);
  border-radius: 3px;
  font-size: 10px;
  text-align: center;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
}
.refresh-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.refresh-btn:hover {
  background: var(--color-bg-tertiary);
}

.stats-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 3px 12px;
  background: var(--color-bg-secondary);
  border-bottom: 1px solid var(--color-border-light);
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.stat-item {
  display: flex;
  align-items: center;
  gap: 4px;
}

.process-list {
  flex: 1;
  overflow: auto;
}
.proc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
}
.proc-table th {
  text-align: left;
  padding: 4px 8px;
  font-weight: 600;
  color: var(--color-text-secondary);
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  position: sticky;
  top: 0;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.proc-table th:hover {
  color: var(--color-accent);
}
.proc-table th.sorted {
  color: var(--color-accent);
}
.th-label {
  display: inline-flex;
  align-items: center;
}
.sort-ind {
  font-size: 9px;
  margin-left: 2px;
}
.proc-table td {
  padding: 3px 8px;
  border-bottom: 1px solid var(--color-border-light);
}
.proc-row:hover {
  background: var(--color-bg-secondary);
}
.mono {
  font-family: var(--font-mono);
  font-size: 11px;
}
.col-pid {
  width: 60px;
}
.col-name {
  min-width: 120px;
}
.col-cpu {
  width: 60px;
}
.col-mem {
  width: 70px;
}
.col-user {
  width: 70px;
}
.col-time {
  width: 50px;
}
.col-action {
  width: 30px;
}
.pid-cell {
  color: var(--color-text-tertiary);
}
.name-cell {
  max-width: 0;
}
.proc-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}
.user-cell {
  font-size: 11px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.time-cell {
  color: var(--color-text-tertiary);
}
.action-cell {
  text-align: center;
}
.kill-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  opacity: 0;
}
.proc-row:hover .kill-btn {
  opacity: 1;
}
.kill-btn:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
}
.kill-btn:disabled {
  opacity: 0.5;
}

.load-more-hint {
  text-align: center;
  padding: 8px;
  font-size: 10px;
  color: var(--color-text-tertiary);
}

.loading-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-text-tertiary);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
