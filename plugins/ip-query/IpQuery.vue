<!-- @author ixxxxoooo -->
<!-- IP 查询助手 — 本机 / 公网 IP 概览 + 任意 IP / 域名地理位置查询（对应原型） -->
<script setup lang="ts">
import { Check, Copy, Info, Loader2, Search } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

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
const { copiedField, copyText } = useCopyFeedback();

watch(queryInput, (v) => {
  pluginData.content = v;
});

/** 展示的结果：优先显示主动查询结果，否则为公网 IP 详情 */
const displayResult = computed(() => queryResult.value ?? publicIp.value);

/** 拼接非空的地理位置片段 */
function joinLocation(result: IpResult | null): string {
  if (!result)
    return '—';
  return [result.country, result.region, result.city].filter(Boolean).join(' · ') || '—';
}

const locationText = computed(() => joinLocation(displayResult.value));
const publicLocationText = computed(() => joinLocation(publicIp.value));

/** 结果键值行（预计算，避免模板内数组变换） */
const detailRows = computed(() => {
  const r = displayResult.value;
  if (!r)
    return [];
  const rows: Array<{ key: string, labelKey: string, value: string }> = [
    { key: 'location', labelKey: 'ipQuery.location', value: locationText.value },
    { key: 'isp', labelKey: 'ipQuery.isp', value: r.isp || '—' },
    { key: 'org', labelKey: 'ipQuery.organization', value: r.org || '—' },
    { key: 'timezone', labelKey: 'ipQuery.timezone', value: r.timezone || '—' },
    { key: 'coords', labelKey: 'ipQuery.coordinates', value: formatCoord(r.latitude, r.longitude) },
  ];
  if (r.as_number)
    rows.push({ key: 'as', labelKey: 'AS', value: r.as_number });
  return rows;
});

function formatCoord(lat: number, lon: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon))
    return '—';
  return `${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`;
}

async function loadLocalIps(): Promise<void> {
  try {
    const ips = await fasty.sysmon.getLocalIps();
    localIps.value = Array.isArray(ips) ? (ips as string[]) : [];
  }
  catch (e: unknown) {
    logger.error('ip-query', '获取本机 IP 失败', e);
  }
}

async function loadPublicIp(): Promise<void> {
  isLoadingPublic.value = true;
  try {
    publicIp.value = ((await fasty.sysmon.queryPublicIp()) as IpResult | null) ?? null;
  }
  catch (e: unknown) {
    logger.error('ip-query', '获取公网 IP 失败', e);
  }
  finally {
    isLoadingPublic.value = false;
  }
}

async function queryIp(): Promise<void> {
  const input = queryInput.value.trim();
  if (!input || isLoadingQuery.value)
    return;
  isLoadingQuery.value = true;
  queryResult.value = null;
  try {
    queryResult.value = ((await fasty.sysmon.queryIp(input)) as IpResult | null) ?? null;
    logger.info('ip-query', `查询完成: ${input}`);
  }
  catch (e: unknown) {
    logger.error('ip-query', `查询失败: ${input}`, e);
    queryResult.value = null;
  }
  finally {
    isLoadingQuery.value = false;
  }
}

onMounted(async () => {
  if (pluginData.content)
    queryInput.value = pluginData.content;
  await Promise.all([loadLocalIps(), loadPublicIp()]);
  if (queryInput.value.trim())
    void queryIp();
});
</script>

<template>
  <div class="pl-pad ip-query">
    <div class="pl-cards c3">
      <div class="pl-stat">
        <small>{{ $t('ipQuery.localIps') }}</small>
        <b>{{ localIps[0] ?? '—' }}</b>
        <em>{{ localIps.length > 1 ? `+${localIps.length - 1}` : $t('ipQuery.intranet') }}</em>
      </div>
      <div class="pl-stat">
        <small>{{ $t('ipQuery.publicIp') }}</small>
        <b>
          <Loader2 v-if="isLoadingPublic" :size="16" class="ip-spin" />
          <template v-else>{{ publicIp?.ip ?? '—' }}</template>
        </b>
        <em>{{ publicIp?.isp || $t('ipQuery.fetchFailedShort') }}</em>
      </div>
      <div class="pl-stat">
        <small>{{ $t('ipQuery.location') }}</small>
        <b class="ip-loc">{{ publicLocationText }}</b>
        <em>{{ publicIp?.timezone || '—' }}</em>
      </div>
    </div>

    <div class="pl-field ip-field">
      <span>{{ $t('ipQuery.queryAny') }}</span>
      <div class="pl-line">
        <input
          v-model="queryInput"
          class="pl-input mono pl-grow"
          :placeholder="$t('ipQuery.inputPlaceholder')"
          @keydown.enter="queryIp"
        >
        <button type="button" class="pl-btn primary" :disabled="isLoadingQuery || !queryInput.trim()" @click="queryIp">
          <Loader2 v-if="isLoadingQuery" :size="14" class="ip-spin" />
          <Search v-else :size="14" />
          {{ $t('ipQuery.query') }}
        </button>
      </div>
    </div>

    <div v-if="displayResult" class="pl-card ip-res">
      <div class="pl-map">
        <i class="pl-map-pin"><Info :size="14" /></i>
        <span class="pl-map-ring" />
        <span class="pl-map-ring b" />
      </div>
      <div class="pl-kv">
        <span>IP</span>
        <b class="ip-copy" @click="copyText(displayResult.ip, 'ip')">
          {{ displayResult.ip }}
          <Check v-if="copiedField === 'ip'" :size="12" class="ip-ok" />
          <Copy v-else :size="12" class="ip-hint" />
        </b>
        <template v-for="row in detailRows" :key="row.key">
          <span>{{ row.labelKey === 'AS' ? 'AS' : $t(row.labelKey) }}</span>
          <b>{{ row.value }}</b>
        </template>
      </div>
    </div>
    <div v-else-if="isLoadingQuery" class="ip-empty">
      <Loader2 :size="18" class="ip-spin" />
      {{ $t('ipQuery.querying') }}
    </div>
  </div>
</template>

<style scoped>
.ip-field {
  flex: none;
}
.ip-res {
  display: grid;
  grid-template-columns: minmax(180px, 220px) minmax(0, 1fr);
  gap: var(--space-8);
  align-items: center;
}
.ip-loc {
  font-size: var(--text-md);
}
.ip-copy {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  font-family: var(--font-mono);
  cursor: pointer;
}
.ip-hint {
  color: var(--color-text-tertiary);
  opacity: 0;
}
.ip-copy:hover .ip-hint {
  opacity: 1;
}
.ip-ok {
  color: var(--color-success);
}
.ip-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  padding: var(--space-10);
  color: var(--color-text-tertiary);
}
.ip-spin {
  animation: ip-spin 1s linear infinite;
}
@keyframes ip-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
