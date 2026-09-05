<!-- @author ygw -->
<!-- 进程管理 — 查看/搜索/排序/终止系统进程 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, inject, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import {
  Search, RefreshCw, Loader2, XCircle, ArrowUpDown,
  Cpu, MemoryStick, Clock, Activity,
} from 'lucide-vue-next';
import { logger } from '@/utils/logger';

const pluginData = inject<Record<string, string>>('pluginData', {});

interface ProcessInfo {
  pid: number;
  name: string;
  cpu_usage: number;
  memory: number;
  status: string;
  exe: string;
  run_time: number;
  user: string;
}

const processes = ref<ProcessInfo[]>([]);
const searchQuery = ref('');
const sortBy = ref<'cpu' | 'memory' | 'name' | 'pid'>('cpu');
const isLoading = ref(false);
const killingPid = ref<number | null>(null);
const autoRefresh = ref(true);
let refreshTimer: ReturnType<typeof setInterval> | null = null;

watch(searchQuery, (v) => { pluginData.content = v; });

/** 过滤后的进程列表 */
const filteredProcesses = computed(() => {
  const q = searchQuery.value.toLowerCase().trim();
  if (!q) return processes.value;
  return processes.value.filter(
    (p) => p.name.toLowerCase().includes(q) ||
           String(p.pid).includes(q) ||
           p.exe.toLowerCase().includes(q) ||
           p.user.toLowerCase().includes(q)
  );
});

/** 加载进程列表 */
async function loadProcesses() {
  try {
    processes.value = await invoke<ProcessInfo[]>('get_processes', {
      sortBy: sortBy.value,
      limit: 300,
    });
  } catch (e) {
    logger.error('process-manager', '获取进程列表失败', e);
  }
}

/** 终止进程 */
async function killProcess(pid: number, name: string) {
  if (!confirm(`确定要终止进程 "${name}" (PID: ${pid}) 吗？`)) return;
  killingPid.value = pid;
  try {
    const msg = await invoke<string>('kill_process', { pid });
    logger.info('process-manager', msg);
    await loadProcesses();
  } catch (e: any) {
    logger.error('process-manager', `终止进程失败: ${e}`);
    alert(`终止失败: ${e}`);
  } finally {
    killingPid.value = null;
  }
}

/** 切换排序 */
function toggleSort(field: typeof sortBy.value) {
  sortBy.value = field;
  void loadProcesses();
}

/** 格式化字节 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + units[i];
}

/** 格式化运行时间 */
function formatRuntime(secs: number): string {
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`;
  return `${Math.floor(secs / 86400)}d`;
}

/** CPU 使用率颜色 */
function cpuColor(usage: number): string {
  if (usage > 80) return 'var(--color-error)';
  if (usage > 50) return 'var(--color-warning)';
  if (usage > 10) return 'var(--color-accent)';
  return 'var(--color-text-primary)';
}

/** 内存颜色 */
function memColor(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb > 1024) return 'var(--color-error)';
  if (mb > 500) return 'var(--color-warning)';
  return 'var(--color-text-primary)';
}

onMounted(async () => {
  if (pluginData.content) searchQuery.value = pluginData.content;
  isLoading.value = true;
  await loadProcesses();
  isLoading.value = false;
  refreshTimer = setInterval(() => {
    if (autoRefresh.value) void loadProcesses();
  }, 5000);
});

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer);
});
</script>

<template>
  <div class="process-manager">
    <!-- 工具栏 -->
    <div class="toolbar">
      <div class="search-wrap">
        <Search :size="14" class="search-icon" />
        <input
          v-model="searchQuery"
          type="text"
          class="search-input"
          placeholder="搜索进程名、PID 或路径..."
        />
      </div>
      <div class="sort-group">
        <button :class="['sort-btn', { active: sortBy === 'cpu' }]" @click="toggleSort('cpu')" title="按 CPU 排序">
          <Cpu :size="12" /> CPU
        </button>
        <button :class="['sort-btn', { active: sortBy === 'memory' }]" @click="toggleSort('memory')" title="按内存排序">
          <MemoryStick :size="12" /> 内存
        </button>
        <button :class="['sort-btn', { active: sortBy === 'name' }]" @click="toggleSort('name')" title="按名称排序">
          <ArrowUpDown :size="12" /> 名称
        </button>
      </div>
      <label class="auto-refresh-toggle">
        <input type="checkbox" v-model="autoRefresh" />
        <span>自动刷新</span>
      </label>
      <button class="refresh-btn" @click="loadProcesses" title="刷新">
        <RefreshCw :size="13" />
      </button>
    </div>

    <!-- 统计栏 -->
    <div class="stats-bar">
      <span class="stat-item"><Activity :size="12" /> {{ filteredProcesses.length }} 个进程</span>
    </div>

    <!-- 进程列表 -->
    <div class="process-list" v-if="!isLoading">
      <table class="proc-table">
        <thead>
          <tr>
            <th class="col-pid">PID</th>
            <th class="col-name">进程名</th>
            <th class="col-cpu">CPU</th>
            <th class="col-mem">内存</th>
            <th class="col-user">用户</th>
            <th class="col-time">运行</th>
            <th class="col-action"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="proc in filteredProcesses" :key="proc.pid" class="proc-row">
            <td class="mono pid-cell">{{ proc.pid }}</td>
            <td class="name-cell" :title="proc.exe">
              <span class="proc-name">{{ proc.name }}</span>
              <span v-if="proc.exe" class="proc-path">{{ proc.exe }}</span>
            </td>
            <td class="mono" :style="{ color: cpuColor(proc.cpu_usage) }">
              {{ proc.cpu_usage > 0 ? proc.cpu_usage.toFixed(1) + '%' : '—' }}
            </td>
            <td class="mono" :style="{ color: memColor(proc.memory) }">
              {{ formatBytes(proc.memory) }}
            </td>
            <td class="user-cell">{{ proc.user || '—' }}</td>
            <td class="mono time-cell">{{ formatRuntime(proc.run_time) }}</td>
            <td class="action-cell">
              <button
                class="kill-btn"
                :disabled="killingPid === proc.pid"
                @click.stop="killProcess(proc.pid, proc.name)"
                title="终止进程"
              >
                <Loader2 v-if="killingPid === proc.pid" :size="12" class="spin" />
                <XCircle v-else :size="12" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="loading-state">
      <Loader2 :size="20" class="spin" /> 加载中...
    </div>
  </div>
</template>

<style scoped>
.process-manager { display:flex; flex-direction:column; height:100%; }

.toolbar { display:flex; align-items:center; gap:6px; padding:6px 10px; border-bottom:1px solid var(--color-border-light); flex-shrink:0; }
.search-wrap { flex:1; display:flex; align-items:center; gap:6px; padding:4px 10px; background:var(--color-bg-secondary); border-radius:var(--radius-md); }
.search-icon { color:var(--color-text-tertiary); flex-shrink:0; }
.search-input { flex:1; border:none; outline:none; background:transparent; font-size:12px; color:var(--color-text-primary); }
.sort-group { display:flex; gap:2px; }
.sort-btn { display:flex; align-items:center; gap:3px; padding:4px 8px; border:none; background:transparent; color:var(--color-text-tertiary); font-size:11px; border-radius:var(--radius-sm); cursor:pointer; }
.sort-btn:hover { background:var(--color-bg-tertiary); color:var(--color-text-primary); }
.sort-btn.active { color:var(--color-accent); background:color-mix(in srgb, var(--color-accent) 10%, transparent); }
.auto-refresh-toggle { display:flex; align-items:center; gap:4px; font-size:11px; color:var(--color-text-tertiary); cursor:pointer; white-space:nowrap; }
.auto-refresh-toggle input { accent-color:var(--color-accent); }
.refresh-btn { display:flex; align-items:center; justify-content:center; width:28px; height:28px; border:none; background:transparent; color:var(--color-text-tertiary); border-radius:var(--radius-sm); cursor:pointer; }
.refresh-btn:hover { background:var(--color-bg-tertiary); }

.stats-bar { display:flex; align-items:center; gap:12px; padding:3px 12px; background:var(--color-bg-secondary); border-bottom:1px solid var(--color-border-light); font-size:11px; color:var(--color-text-tertiary); flex-shrink:0; }
.stat-item { display:flex; align-items:center; gap:4px; }

.process-list { flex:1; overflow:auto; }
.proc-table { width:100%; border-collapse:collapse; font-size:11px; }
.proc-table th { text-align:left; padding:4px 8px; font-weight:600; color:var(--color-text-secondary); border-bottom:1px solid var(--color-border-light); background:var(--color-bg-secondary); position:sticky; top:0; font-size:10px; text-transform:uppercase; letter-spacing:0.5px; }
.proc-table td { padding:3px 8px; border-bottom:1px solid var(--color-border-light); }
.proc-row:hover { background:var(--color-bg-secondary); }
.mono { font-family:var(--font-mono); font-size:11px; }
.col-pid { width:60px; }
.col-name { min-width:120px; }
.col-cpu { width:60px; }
.col-mem { width:70px; }
.col-user { width:70px; }
.col-time { width:50px; }
.col-action { width:30px; }
.pid-cell { color:var(--color-text-tertiary); }
.name-cell { display:flex; flex-direction:column; gap:1px; }
.proc-name { font-size:12px; font-weight:500; color:var(--color-text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.proc-path { font-size:10px; color:var(--color-text-tertiary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:200px; }
.user-cell { font-size:11px; color:var(--color-text-tertiary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.time-cell { color:var(--color-text-tertiary); }
.action-cell { text-align:center; }
.kill-btn { display:flex; align-items:center; justify-content:center; width:22px; height:22px; border:none; background:transparent; color:var(--color-text-tertiary); border-radius:var(--radius-sm); cursor:pointer; opacity:0; }
.proc-row:hover .kill-btn { opacity:1; }
.kill-btn:hover { color:var(--color-error); background:color-mix(in srgb, var(--color-error) 10%, transparent); }
.kill-btn:disabled { opacity:0.5; }

.loading-state { flex:1; display:flex; align-items:center; justify-content:center; gap:8px; color:var(--color-text-tertiary); }
.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
