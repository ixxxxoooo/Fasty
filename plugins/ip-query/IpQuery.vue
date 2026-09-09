<!-- @author ixxxxoooo -->
<!-- IP 查询助手 — 查询本机/公网 IP、任意 IP/域名地理位置信息 -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import { Building2, Check, Clock, Copy, Globe, Loader2, MapPin, Navigation, Wifi } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useKeyboard } from '@/composables/useKeyboard';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

/** IP 查询结果 */
interface IpResult {
  ip: string
  country: string
  region: string
  city: string
  isp: string
  timezone: string
  longitude: number
  latitude: number
  org: string
  as_number: string
}

const queryInput = ref('');
const localIps = ref<string[]>([]);
const publicIp = ref<IpResult | null>(null);
const queryResult = ref<IpResult | null>(null);
const isLoadingPublic = ref(false);
const isLoadingQuery = ref(false);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;
/** 子输入框取消监听函数 */
let subInputUnlisten: (() => void) | null = null;

watch(queryInput, (v) => {
  pluginData.content = v;
});

/** 展示的结果 */
const displayResult = computed(() => queryResult.value || publicIp.value);

/** 地理位置展示文本（预计算，避免模板内 .filter()） */
const locationText = computed(() => {
  const result = displayResult.value;
  if (!result)
    return '—';
  return [result.country, result.region, result.city].filter(Boolean).join(' · ') || '—';
});

/** 获取本机 IP */
async function loadLocalIps() {
  try {
    localIps.value = await invoke<string[]>('get_local_ips');
  }
  catch (e) {
    logger.error('ip-query', '获取本机 IP 失败', e);
  }
}

/** 获取公网 IP */
async function loadPublicIp() {
  isLoadingPublic.value = true;
  try {
    publicIp.value = await invoke<IpResult>('query_public_ip');
  }
  catch (e) {
    logger.error('ip-query', '获取公网 IP 失败', e);
  }
  finally {
    isLoadingPublic.value = false;
  }
}

/** 查询指定 IP */
async function queryIp() {
  const input = queryInput.value.trim();
  if (!input)
    return;
  isLoadingQuery.value = true;
  queryResult.value = null;
  try {
    queryResult.value = await invoke<IpResult>('query_ip', { ip: input });
    logger.info('ip-query', `查询完成: ${input}`);
  }
  catch (e: unknown) {
    logger.error('ip-query', `查询失败: ${input}`, e instanceof Error ? e : new Error(String(e)));
    queryResult.value = null;
  }
  finally {
    isLoadingQuery.value = false;
  }
}

/** 复制文本 */
function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

/** 格式化坐标 */
function formatCoord(lat: number, lon: number): string {
  return `${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`;
}

useKeyboard([{ key: 'Enter', fireInInput: true, handler: () => void queryIp() }]);

onMounted(async () => {
  if (pluginData.content)
    queryInput.value = pluginData.content;

  // 使用子输入框：标题栏承载输入，回车触发查询
  subInputUnlisten = await fasty.setSubInput(
    ({ text }) => {
      queryInput.value = text;
    },
    t('ipQuery.inputPlaceholder'),
    true,
  );

  if (pluginData.content) {
    await fasty.setSubInputValue(pluginData.content);
  }

  await Promise.all([loadLocalIps(), loadPublicIp()]);
});

onUnmounted(() => {
  if (subInputUnlisten)
    subInputUnlisten();
  void fasty.removeSubInput();
});
</script>

<template>
  <div class="ip-query">
    <!-- 本机 IP 概览 -->
    <div class="ip-cards">
      <div class="ip-card local">
        <div class="card-header">
          <Wifi :size="14" />
          <span>{{ $t('ipQuery.localIps') }}</span>
        </div>
        <div class="card-body">
          <div v-for="ip in localIps" :key="ip" class="ip-row" @click="copyText(ip, ip)">
            <span class="ip-value">{{ ip }}</span>
            <Check v-if="copiedField === ip" :size="12" class="copied" />
            <Copy v-else :size="12" class="copy-icon" />
          </div>
          <span v-if="localIps.length === 0" class="ip-empty">{{ $t('ipQuery.notDetected') }}</span>
        </div>
      </div>

      <div class="ip-card public">
        <div class="card-header">
          <Globe :size="14" />
          <span>{{ $t('ipQuery.publicIp') }}</span>
        </div>
        <div class="card-body">
          <div v-if="isLoadingPublic" class="ip-loading">
            <Loader2 :size="14" class="spin" /> {{ $t('ipQuery.querying') }}
          </div>
          <div v-else-if="publicIp" class="ip-row" @click="copyText(publicIp.ip, 'public')">
            <span class="ip-value">{{ publicIp.ip }}</span>
            <Check v-if="copiedField === 'public'" :size="12" class="copied" />
            <Copy v-else :size="12" class="copy-icon" />
          </div>
          <span v-else class="ip-empty">{{ $t('ipQuery.fetchFailed') }}</span>
        </div>
      </div>
    </div>

    <!-- 详细信息 -->
    <div v-if="displayResult" class="result-detail">
      <h3 class="detail-title">
        <MapPin :size="14" />
        {{ queryResult ? $t('ipQuery.queryResult') : $t('ipQuery.publicIpDetail') }}
      </h3>
      <div class="detail-grid">
        <div class="detail-item" @click="copyText(displayResult!.ip, 'r-ip')">
          <Globe :size="13" class="detail-icon" />
          <span class="detail-label">{{ $t('ipQuery.ipAddress') }}</span>
          <span class="detail-value">{{ displayResult!.ip }}</span>
          <Check v-if="copiedField === 'r-ip'" :size="11" class="copied" />
          <Copy v-else :size="11" class="copy-hint" />
        </div>
        <div class="detail-item">
          <MapPin :size="13" class="detail-icon" />
          <span class="detail-label">{{ $t('ipQuery.location') }}</span>
          <span class="detail-value">{{ locationText }}</span>
        </div>
        <div class="detail-item">
          <Building2 :size="13" class="detail-icon" />
          <span class="detail-label">{{ $t('ipQuery.isp') }}</span>
          <span class="detail-value">{{ displayResult!.isp || '—' }}</span>
        </div>
        <div class="detail-item">
          <Building2 :size="13" class="detail-icon" />
          <span class="detail-label">{{ $t('ipQuery.organization') }}</span>
          <span class="detail-value">{{ displayResult!.org || '—' }}</span>
        </div>
        <div class="detail-item">
          <Clock :size="13" class="detail-icon" />
          <span class="detail-label">{{ $t('ipQuery.timezone') }}</span>
          <span class="detail-value">{{ displayResult!.timezone || '—' }}</span>
        </div>
        <div class="detail-item">
          <Navigation :size="13" class="detail-icon" />
          <span class="detail-label">{{ $t('ipQuery.coordinates') }}</span>
          <span class="detail-value">{{ formatCoord(displayResult!.latitude, displayResult!.longitude) }}</span>
        </div>
        <div v-if="displayResult!.as_number" class="detail-item">
          <Globe :size="13" class="detail-icon" />
          <span class="detail-label">AS</span>
          <span class="detail-value">{{ displayResult!.as_number }}</span>
        </div>
      </div>
    </div>

    <div v-else-if="isLoadingQuery" class="loading-state">
      <Loader2 :size="20" class="spin" />
      <span>{{ $t('ipQuery.querying') }}</span>
    </div>
  </div>
</template>

<style scoped>
.ip-query {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 12px;
  padding: 12px;
  overflow-y: auto;
}

.ip-cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  flex-shrink: 0;
}
.ip-card {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-primary);
}
.card-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
  margin-bottom: 6px;
}
.card-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ip-row {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: var(--radius-sm);
}
.ip-row:hover {
  background: var(--color-bg-secondary);
}
.ip-value {
  font-size: 14px;
  font-weight: 500;
  color: var(--color-text-primary);
  font-family: var(--font-mono);
}
.copy-icon {
  color: var(--color-text-tertiary);
  opacity: 0;
}
.ip-row:hover .copy-icon {
  opacity: 1;
}
.copied {
  color: var(--color-success);
}
.ip-empty {
  font-size: 12px;
  color: var(--color-text-tertiary);
}
.ip-loading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.result-detail {
  flex: 1;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  padding: 12px;
  background: var(--color-bg-primary);
}
.detail-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 10px;
}
.detail-grid {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.detail-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  cursor: default;
}
.detail-item:hover {
  background: var(--color-bg-secondary);
}
.detail-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.detail-label {
  font-size: 12px;
  color: var(--color-text-tertiary);
  width: 56px;
  flex-shrink: 0;
}
.detail-value {
  flex: 1;
  font-size: 13px;
  color: var(--color-text-primary);
  word-break: break-all;
}
.copy-hint {
  color: var(--color-text-tertiary);
  opacity: 0;
  flex-shrink: 0;
}
.detail-item:hover .copy-hint {
  opacity: 0.6;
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
