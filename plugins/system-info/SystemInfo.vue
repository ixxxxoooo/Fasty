<!-- @author ixxxxoooo -->
<!-- 系统信息 — CPU/内存/磁盘/网络/操作系统实时监控 -->
<script setup lang="ts">
import type { BatteryInfo } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { Battery, Clock, Cpu, HardDrive, Loader2, MemoryStick, Monitor, Network, RefreshCw } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();

interface CpuInfo {
  brand: string
  physical_cores: number
  logical_cores: number
  usage: number
  per_core_usage: number[]
  frequency: number
}
interface MemoryInfo {
  total: number
  used: number
  available: number
  usage_percent: number
  swap_total: number
  swap_used: number
}
interface DiskInfo {
  name: string
  mount_point: string
  fs_type: string
  total: number
  available: number
  usage_percent: number
  is_removable: boolean
}
interface NetworkInfo {
  name: string
  received: number
  transmitted: number
}
interface OsInfo {
  name: string
  kernel_version: string
  os_version: string
  hostname: string
  uptime: number
  arch: string
}
interface FullSystemInfo {
  os: OsInfo
  cpu: CpuInfo
  memory: MemoryInfo
  disks: DiskInfo[]
  networks: NetworkInfo[]
}

const sysInfo = ref<FullSystemInfo | null>(null);
const isLoading = ref(false);
const activeTab = ref<'overview' | 'cpu' | 'disk' | 'network'>('overview');
let refreshTimer: ReturnType<typeof setInterval> | null = null;

/** 电池信息（字段对齐 Rust BatteryInfo） */
const batteryInfo = ref<BatteryInfo | null>(null);

const tabs = computed(() => [
  { key: 'overview' as const, label: t('systemInfo.overview'), icon: Monitor },
  { key: 'cpu' as const, label: t('systemInfo.cpu'), icon: Cpu },
  { key: 'disk' as const, label: t('systemInfo.disk'), icon: HardDrive },
  { key: 'network' as const, label: t('systemInfo.network'), icon: Network },
]);

async function loadInfo() {
  try {
    sysInfo.value = await invoke<FullSystemInfo>('get_system_info');
    // 获取电池信息
    try {
      batteryInfo.value = await fasty.getBatteryInfo();
    }
    catch (e: unknown) {
      logger.debug('system-info', '获取电池信息失败（台式机无电池）', e);
      batteryInfo.value = null;
    }
  }
  catch (e) {
    logger.error('system-info', '获取系统信息失败', e);
  }
}

/** 格式化字节 */
function formatBytes(bytes: number): string {
  if (bytes === 0)
    return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`;
}

/** 格式化运行时间 */
function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const parts = [];
  if (d > 0)
    parts.push(t('systemInfo.uptimeDays', { n: d }));
  if (h > 0)
    parts.push(t('systemInfo.uptimeHours', { n: h }));
  parts.push(t('systemInfo.uptimeMinutes', { n: m }));
  return parts.join(' ');
}

/** 使用率样式颜色 */
function usageColor(pct: number): string {
  if (pct >= 90)
    return 'var(--color-error)';
  if (pct >= 70)
    return 'var(--color-warning)';
  return 'var(--color-accent)';
}

/** 电池剩余时间（分钟 → 可读文本，-1 表示未知） */
function formatTimeRemaining(min: number): string {
  if (min < 0)
    return '—';
  if (min < 60)
    return t('systemInfo.timeRemainingMin', { n: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

/** 电源来源文案 */
const batteryPowerLabel = computed(() => {
  if (!batteryInfo.value)
    return '—';
  switch (batteryInfo.value.power_source) {
    case 'ac':
      return t('systemInfo.powerAc');
    case 'battery':
      return t('systemInfo.powerBattery');
    default:
      return t('systemInfo.powerUnknown');
  }
});

onMounted(async () => {
  isLoading.value = true;
  await loadInfo();
  isLoading.value = false;
  refreshTimer = setInterval(loadInfo, 5000);
});

onUnmounted(() => {
  if (refreshTimer)
    clearInterval(refreshTimer);
});
</script>

<template>
  <div class="system-info">
    <!-- 标签栏 -->
    <div class="tab-bar">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="tab-btn"
        :class="[{ active: activeTab === tab.key }]"
        @click="activeTab = tab.key"
      >
        <component :is="tab.icon" :size="13" />
        {{ tab.label }}
      </button>
      <div class="tab-spacer" />
      <button class="refresh-btn" :title="$t('common.refresh')" @click="loadInfo">
        <RefreshCw :size="13" />
      </button>
    </div>

    <div v-if="isLoading && !sysInfo" class="loading-state">
      <Loader2 :size="20" class="spin" /> {{ $t('common.loading') }}
    </div>

    <div v-else-if="sysInfo" class="info-content">
      <!-- 总览 -->
      <template v-if="activeTab === 'overview'">
        <div class="overview-grid">
          <!-- OS -->
          <div class="info-card">
            <div class="card-icon">
              <Monitor :size="18" />
            </div>
            <div class="card-content">
              <span class="card-label">{{ $t('systemInfo.os') }}</span>
              <span class="card-value">{{ sysInfo.os.name }} {{ sysInfo.os.os_version }}</span>
              <span class="card-sub">{{ sysInfo.os.hostname }} · {{ sysInfo.os.arch }}</span>
            </div>
          </div>
          <!-- Uptime -->
          <div class="info-card">
            <div class="card-icon">
              <Clock :size="18" />
            </div>
            <div class="card-content">
              <span class="card-label">{{ $t('systemInfo.uptime') }}</span>
              <span class="card-value">{{ formatUptime(sysInfo.os.uptime) }}</span>
              <span class="card-sub">{{ $t('systemInfo.kernel') }} {{ sysInfo.os.kernel_version }}</span>
            </div>
          </div>
          <!-- CPU -->
          <div class="info-card">
            <div class="card-icon">
              <Cpu :size="18" />
            </div>
            <div class="card-content">
              <span class="card-label">{{ $t('systemInfo.cpu') }}</span>
              <span class="card-value">{{ sysInfo.cpu.brand }}</span>
              <span class="card-sub">{{
                $t('systemInfo.coresAndThreads', {
                  cores: sysInfo.cpu.physical_cores,
                  threads: sysInfo.cpu.logical_cores,
                })
              }}
                · {{ sysInfo.cpu.frequency }} MHz</span>
            </div>
            <div class="card-gauge">
              <div class="gauge-ring" :style="{ '--pct': sysInfo.cpu.usage, '--clr': usageColor(sysInfo.cpu.usage) }">
                <span class="gauge-text">{{ sysInfo.cpu.usage }}%</span>
              </div>
            </div>
          </div>
          <!-- Memory -->
          <div class="info-card">
            <div class="card-icon">
              <MemoryStick :size="18" />
            </div>
            <div class="card-content">
              <span class="card-label">{{ $t('systemInfo.memory') }}</span>
              <span class="card-value">{{ formatBytes(sysInfo.memory.used) }} / {{ formatBytes(sysInfo.memory.total) }}</span>
              <div class="progress-bar">
                <div
                  class="progress-fill"
                  :style="{
                    width: `${sysInfo.memory.usage_percent}%`,
                    background: usageColor(sysInfo.memory.usage_percent),
                  }"
                />
              </div>
            </div>
            <div class="card-gauge">
              <div
                class="gauge-ring"
                :style="{ '--pct': sysInfo.memory.usage_percent, '--clr': usageColor(sysInfo.memory.usage_percent) }"
              >
                <span class="gauge-text">{{ sysInfo.memory.usage_percent }}%</span>
              </div>
            </div>
          </div>
          <!-- Battery（笔记本才显示） -->
          <div v-if="batteryInfo" class="info-card">
            <div class="card-icon battery-icon">
              <Battery :size="18" />
            </div>
            <div class="card-content">
              <span class="card-label">{{ $t('systemInfo.battery') }}</span>
              <span class="card-value">
                {{ batteryInfo.level }}%
                <template v-if="batteryInfo.is_charging"> · {{ $t('systemInfo.charging') }}</template>
                <template v-else-if="batteryInfo.is_full">{{ $t('systemInfo.fullyCharged') }}</template>
              </span>
              <span class="card-sub">{{ batteryPowerLabel }} · {{ formatTimeRemaining(batteryInfo.time_remaining) }}</span>
            </div>
            <div class="card-gauge">
              <div
                class="gauge-ring"
                :style="{
                  '--pct': batteryInfo.level,
                  '--clr':
                    batteryInfo.level <= 20
                      ? 'var(--color-error)'
                      : batteryInfo.level <= 50
                        ? 'var(--color-warning)'
                        : 'var(--color-success)',
                }"
              >
                <span class="gauge-text">{{ batteryInfo.level }}%</span>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- CPU 详情 -->
      <template v-if="activeTab === 'cpu'">
        <div class="cpu-detail">
          <div class="cpu-header">
            <span class="cpu-brand">{{ sysInfo.cpu.brand }}</span>
            <span class="cpu-meta">{{
              $t('systemInfo.coresAndThreads', {
                cores: sysInfo.cpu.physical_cores,
                threads: sysInfo.cpu.logical_cores,
              })
            }}
              · {{ sysInfo.cpu.frequency }} MHz</span>
          </div>
          <div class="core-grid">
            <div v-for="(usage, i) in sysInfo.cpu.per_core_usage" :key="`core-${i}`" class="core-item">
              <span class="core-label">{{ $t('systemInfo.coreLabel', { n: i }) }}</span>
              <div class="core-bar-wrap">
                <div class="core-bar" :style="{ width: `${usage}%`, background: usageColor(usage) }" />
              </div>
              <span class="core-pct">{{ usage }}%</span>
            </div>
          </div>
        </div>
      </template>

      <!-- 磁盘 -->
      <template v-if="activeTab === 'disk'">
        <div class="disk-list">
          <div v-for="disk in sysInfo.disks" :key="disk.mount_point" class="disk-item">
            <div class="disk-header">
              <HardDrive :size="14" />
              <span class="disk-name">{{ disk.name || disk.mount_point }}</span>
              <span class="disk-badge">{{ disk.fs_type }}</span>
              <span v-if="disk.is_removable" class="disk-badge removable">{{ $t('systemInfo.removable') }}</span>
            </div>
            <div class="disk-info">
              <span>{{ disk.mount_point }}</span>
              <span>{{ formatBytes(disk.total - disk.available) }} / {{ formatBytes(disk.total) }}</span>
            </div>
            <div class="progress-bar">
              <div
                class="progress-fill"
                :style="{ width: `${disk.usage_percent}%`, background: usageColor(disk.usage_percent) }"
              />
            </div>
            <span class="disk-pct">{{
              $t('systemInfo.diskUsage', { pct: disk.usage_percent, free: formatBytes(disk.available) })
            }}</span>
          </div>
        </div>
      </template>

      <!-- 网络 -->
      <template v-if="activeTab === 'network'">
        <div class="network-list">
          <div v-for="net in sysInfo.networks" :key="net.name" class="network-item">
            <div class="net-header">
              <Network :size="14" />
              <span class="net-name">{{ net.name }}</span>
            </div>
            <div class="net-stats">
              <span class="net-stat">↓ {{ formatBytes(net.received) }}</span>
              <span class="net-stat">↑ {{ formatBytes(net.transmitted) }}</span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped src="./SystemInfo.css"></style>
