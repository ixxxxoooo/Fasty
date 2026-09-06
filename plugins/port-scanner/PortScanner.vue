<!-- @author ixxxxoooo -->
<!-- 端口查询器 — 查询端口占用、扫描端口范围、显示监听端口 -->
<script setup lang="ts">
import { ref, onMounted, inject, watch, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { invoke } from '@tauri-apps/api/core';
import {
  Search, Network, RefreshCw, Loader2, Copy, Check, AlertTriangle,
  Activity, Server,
} from 'lucide-vue-next';
import { useKeyboard } from '@/composables/useKeyboard';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

interface PortInfo {
  port: number;
  protocol: string;
  state: string;
  pid: number | null;
  process_name: string;
  local_address: string;
}

const queryInput = ref('');
const queryResults = ref<PortInfo[]>([]);
const listeningPorts = ref<PortInfo[]>([]);
const isQuerying = ref(false);
const isLoadingAll = ref(false);
const activeTab = ref<'query' | 'listening'>('query');
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

watch(queryInput, (v) => { pluginData.content = v; });

/** 查询端口 */
async function queryPort() {
  const input = queryInput.value.trim();
  if (!input) return;

  // 解析端口或端口范围
  const rangeMatch = input.match(/^(\d+)\s*[-~]\s*(\d+)$/);
  isQuerying.value = true;
  queryResults.value = [];

  try {
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1]);
      const end = parseInt(rangeMatch[2]);
      queryResults.value = await invoke<PortInfo[]>('scan_ports', { start, end });
    } else {
      const port = parseInt(input);
      if (isNaN(port) || port < 1 || port > 65535) {
        logger.warn('port-scanner', `无效端口号: ${input}`);
        return;
      }
      queryResults.value = await invoke<PortInfo[]>('query_port', { port });
    }
  } catch (e) {
    logger.error('port-scanner', '查询端口失败', e);
  } finally {
    isQuerying.value = false;
  }
}

/** 加载所有监听端口 */
async function loadListening() {
  isLoadingAll.value = true;
  try {
    listeningPorts.value = await invoke<PortInfo[]>('get_listening_ports');
  } catch (e) {
    logger.error('port-scanner', '获取监听端口失败', e);
  } finally {
    isLoadingAll.value = false;
  }
}

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

/** 状态颜色 */
function stateColor(state: string): string {
  if (state.includes('LISTEN')) return 'var(--color-success)';
  if (state.includes('ESTABLISHED')) return 'var(--color-accent)';
  if (state.includes('CLOSE') || state.includes('TIME_WAIT')) return 'var(--color-warning)';
  return 'var(--color-text-tertiary)';
}

useKeyboard([
  { key: 'Enter', fireInInput: true, handler: () => void queryPort() },
]);

onMounted(async () => {
  if (pluginData.content) queryInput.value = pluginData.content;
  await loadListening();
});
</script>

<template>
  <div class="port-scanner">
    <!-- 搜索栏 -->
    <div class="query-bar">
      <div class="query-input-wrap">
        <Search :size="14" class="query-icon" />
        <input
          v-model="queryInput"
          type="text"
          class="query-input"
          :placeholder="$t('portScanner.inputPlaceholder')"
          @keydown.enter="queryPort"
        />
      </div>
      <button class="query-btn" :disabled="!queryInput.trim() || isQuerying" @click="queryPort">
        <Loader2 v-if="isQuerying" :size="14" class="spin" />
        <Search v-else :size="14" />
        {{ $t('portScanner.query') }}
      </button>
    </div>

    <!-- 标签栏 -->
    <div class="tab-bar">
      <button :class="['tab-btn', { active: activeTab === 'query' }]" @click="activeTab = 'query'">
        <Search :size="13" /> {{ $t('portScanner.queryResults') }}
        <span v-if="queryResults.length" class="tab-count">{{ queryResults.length }}</span>
      </button>
      <button :class="['tab-btn', { active: activeTab === 'listening' }]" @click="activeTab = 'listening'; loadListening()">
        <Activity :size="13" /> {{ $t('portScanner.allListening') }}
        <span v-if="listeningPorts.length" class="tab-count">{{ listeningPorts.length }}</span>
      </button>
      <div class="tab-spacer" />
      <button class="refresh-btn" @click="activeTab === 'listening' ? loadListening() : queryPort()" :title="$t('common.refresh')">
        <RefreshCw :size="13" />
      </button>
    </div>

    <!-- 查询结果 -->
    <div class="result-area" v-if="activeTab === 'query'">
      <div v-if="isQuerying" class="empty-state"><Loader2 :size="18" class="spin" /> {{ $t('portScanner.scanning') }}</div>
      <div v-else-if="queryResults.length === 0 && queryInput" class="empty-state">
        <AlertTriangle :size="18" />
        <span>{{ $t('portScanner.portNotInUse', { port: queryInput }) }}</span>
      </div>
      <div v-else-if="queryResults.length === 0" class="empty-state">{{ $t('portScanner.startHint') }}</div>
      <table v-else class="port-table">
        <thead>
          <tr>
            <th>{{ $t('portScanner.port') }}</th>
            <th>{{ $t('portScanner.protocol') }}</th>
            <th>{{ $t('portScanner.state') }}</th>
            <th>{{ $t('portScanner.pid') }}</th>
            <th>{{ $t('portScanner.process') }}</th>
            <th>{{ $t('portScanner.address') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in queryResults" :key="i">
            <td class="mono">{{ p.port }}</td>
            <td><span class="protocol-badge">{{ p.protocol }}</span></td>
            <td><span class="state-badge" :style="{ color: stateColor(p.state) }">{{ p.state || '—' }}</span></td>
            <td class="mono" @click="copyText(String(p.pid ?? ''), `pid-${i}`)">
              {{ p.pid ?? '—' }}
              <Check v-if="copiedField === `pid-${i}`" :size="10" class="copied" />
            </td>
            <td class="proc-name">{{ p.process_name }}</td>
            <td class="mono addr">{{ p.local_address }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 全部监听端口 -->
    <div class="result-area" v-if="activeTab === 'listening'">
      <div v-if="isLoadingAll" class="empty-state"><Loader2 :size="18" class="spin" /> {{ $t('common.loading') }}</div>
      <table v-else-if="listeningPorts.length > 0" class="port-table">
        <thead>
          <tr>
            <th>{{ $t('portScanner.port') }}</th>
            <th>{{ $t('portScanner.protocol') }}</th>
            <th>{{ $t('portScanner.pid') }}</th>
            <th>{{ $t('portScanner.process') }}</th>
            <th>{{ $t('portScanner.address') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in listeningPorts" :key="i" @click="copyText(String(p.port), `lp-${i}`)">
            <td class="mono port-num">{{ p.port }}</td>
            <td><span class="protocol-badge">{{ p.protocol }}</span></td>
            <td class="mono">{{ p.pid ?? '—' }}</td>
            <td class="proc-name">{{ p.process_name }}</td>
            <td class="mono addr">{{ p.local_address }}</td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty-state">{{ $t('portScanner.noListeningPorts') }}</div>
    </div>
  </div>
</template>

<style scoped>
.port-scanner { display:flex; flex-direction:column; height:100%; }

.query-bar { display:flex; gap:6px; padding:8px 10px; border-bottom:1px solid var(--color-border-light); flex-shrink:0; }
.query-input-wrap { flex:1; display:flex; align-items:center; gap:6px; padding:5px 10px; background:var(--color-bg-secondary); border-radius:var(--radius-md); }
.query-icon { color:var(--color-text-tertiary); flex-shrink:0; }
.query-input { flex:1; border:none; outline:none; background:transparent; font-size:13px; color:var(--color-text-primary); }
.query-btn { display:flex; align-items:center; gap:4px; padding:5px 12px; border:none; background:var(--color-accent); color:#fff; border-radius:var(--radius-md); cursor:pointer; font-size:12px; }
.query-btn:disabled { opacity:0.5; cursor:not-allowed; }

.tab-bar { display:flex; gap:2px; padding:4px 10px; border-bottom:1px solid var(--color-border-light); background:var(--color-bg-secondary); flex-shrink:0; }
.tab-btn { display:flex; align-items:center; gap:4px; padding:4px 10px; border:none; background:transparent; color:var(--color-text-tertiary); font-size:12px; border-radius:var(--radius-sm); cursor:pointer; }
.tab-btn:hover { color:var(--color-text-primary); background:var(--color-bg-tertiary); }
.tab-btn.active { color:var(--color-accent); background:color-mix(in srgb, var(--color-accent) 10%, transparent); font-weight:600; }
.tab-count { font-size:10px; padding:0 5px; background:var(--color-bg-tertiary); border-radius:8px; }
.tab-spacer { flex:1; }
.refresh-btn { display:flex; align-items:center; justify-content:center; width:28px; height:28px; border:none; background:transparent; color:var(--color-text-tertiary); border-radius:var(--radius-sm); cursor:pointer; }
.refresh-btn:hover { background:var(--color-bg-tertiary); }

.result-area { flex:1; overflow:auto; }

.port-table { width:100%; border-collapse:collapse; font-size:12px; }
.port-table th { text-align:left; padding:6px 10px; font-weight:600; color:var(--color-text-secondary); border-bottom:1px solid var(--color-border-light); background:var(--color-bg-secondary); position:sticky; top:0; }
.port-table td { padding:6px 10px; border-bottom:1px solid var(--color-border-light); color:var(--color-text-primary); }
.port-table tbody tr:hover { background:var(--color-bg-secondary); }
.mono { font-family:var(--font-mono); }
.port-num { font-weight:600; color:var(--color-accent); }
.protocol-badge { font-size:10px; padding:1px 5px; border-radius:var(--radius-sm); background:var(--color-bg-tertiary); color:var(--color-text-tertiary); }
.state-badge { font-size:11px; font-weight:500; }
.proc-name { max-width:120px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.addr { max-width:150px; overflow:hidden; text-overflow:ellipsis; }
.copied { color:var(--color-success); margin-left:4px; }

.empty-state { flex:1; display:flex; align-items:center; justify-content:center; gap:8px; color:var(--color-text-tertiary); padding:32px; font-size:13px; }

.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
