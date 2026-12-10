<!-- @author ixxxxoooo -->
<!-- DNS 切换 — macOS 网络服务 DNS 一键切换，支持延迟测速、刷新缓存与自定义方案（对齐原型） -->
<script setup lang="ts">
import { Check, Gauge, Plus, RefreshCw, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { useDnsLatency } from './composables/useDnsLatency';
import { latencyTone, parseDnsServers, parseIpv4List, parseNetworkServices } from './dnsUtils';

/** DNS 方案 */
interface DnsProfile {
  id: string
  name: string
  servers: string[]
  builtin?: boolean
}

const { t } = useI18n();
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});
const { latencies, testing, testAll } = useDnsLatency();

/** 内置 DNS 方案（首项为 DHCP 恢复默认） */
const builtinProfiles = computed<DnsProfile[]>(() => [
  { id: 'dhcp', name: t('dns.restoreDefault'), servers: [], builtin: true },
  { id: 'ali', name: t('dns.builtinAli'), servers: ['223.5.5.5', '223.6.6.6'], builtin: true },
  { id: 'tencent', name: t('dns.builtinTencent'), servers: ['119.29.29.29', '182.254.116.116'], builtin: true },
  { id: 'cloudflare', name: 'Cloudflare', servers: ['1.1.1.1', '1.0.0.1'], builtin: true },
  { id: 'google', name: 'Google', servers: ['8.8.8.8', '8.8.4.4'], builtin: true },
  { id: '114', name: t('dns.builtin114'), servers: ['114.114.114.114'], builtin: true },
]);

const services = ref<string[]>([]);
const selectedService = ref('');
const currentDns = ref<string[]>([]);
const customProfiles = ref<DnsProfile[]>([]);
const switching = ref(false);
const flushing = ref(false);
const showAdd = ref(false);
const newName = ref('');
const newServers = ref('');

const allProfiles = computed(() => [...builtinProfiles.value, ...customProfiles.value]);
const serviceOptions = computed(() => services.value.map(s => ({ value: s, label: s })));

/** 每行展示数据（预计算：激活态、地址文案、延迟），避免模板内函数调用 */
const rows = computed(() =>
  allProfiles.value.map((profile) => {
    const active
      = profile.servers.length === currentDns.value.length && profile.servers.every((s, i) => s === currentDns.value[i]);
    const probe = profile.servers[0];
    const ms = probe ? latencies.value[probe] : undefined;
    return {
      profile,
      active,
      text: profile.servers.length ? profile.servers.join(' · ') : t('dns.dhcpAuto'),
      ms,
      tone: typeof ms === 'number' ? latencyTone(ms) : 'bad',
    };
  }),
);

function loadData(): void {
  if (pluginData?.profiles)
    customProfiles.value = pluginData.profiles;
  if (pluginData?.selectedService)
    selectedService.value = pluginData.selectedService;
}

function saveData(): void {
  pluginData.profiles = customProfiles.value;
  pluginData.selectedService = selectedService.value;
}

async function loadServices(): Promise<void> {
  try {
    const result = await fasty.execCommand('networksetup', ['-listallnetworkservices']);
    services.value = parseNetworkServices(result.stdout);
    if (!selectedService.value && services.value.length) {
      selectedService.value = services.value.find(s => s === 'Wi-Fi') ?? services.value[0];
      saveData();
    }
  }
  catch (e: unknown) {
    logger.error('dns-switch', '获取网络服务失败', e);
  }
}

async function loadCurrentDns(): Promise<void> {
  if (!selectedService.value)
    return;
  try {
    const result = await fasty.execCommand('networksetup', ['-getdnsservers', selectedService.value]);
    currentDns.value = parseDnsServers(result.stdout);
  }
  catch (e: unknown) {
    logger.error('dns-switch', '读取 DNS 失败', e);
    currentDns.value = [];
  }
}

/** 以管理员权限执行 shell 片段（osascript 弹出系统授权） */
async function runPrivileged(shell: string): Promise<void> {
  const escaped = shell.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  await fasty.execCommand('osascript', ['-e', `do shell script "${escaped}" with administrator privileges`]);
}

async function applyProfile(profile: DnsProfile): Promise<void> {
  if (!selectedService.value || switching.value)
    return;
  switching.value = true;
  try {
    const servers = profile.servers.length ? profile.servers.join(' ') : 'Empty';
    await runPrivileged(`networksetup -setdnsservers "${selectedService.value}" ${servers}`);
    await loadCurrentDns();
  }
  catch (e: unknown) {
    logger.error('dns-switch', '切换 DNS 失败', e);
  }
  finally {
    switching.value = false;
  }
}

/** 刷新系统 DNS 缓存 */
async function flushCache(): Promise<void> {
  if (flushing.value)
    return;
  flushing.value = true;
  try {
    await runPrivileged('dscacheutil -flushcache; killall -HUP mDNSResponder');
  }
  catch (e: unknown) {
    logger.error('dns-switch', '刷新 DNS 缓存失败', e);
  }
  finally {
    flushing.value = false;
  }
}

function testAllProfiles(): void {
  void testAll(allProfiles.value.map(p => p.servers[0]).filter(Boolean));
}

async function onServiceChange(): Promise<void> {
  saveData();
  await loadCurrentDns();
}

function addCustomProfile(): void {
  const name = newName.value.trim();
  const servers = parseIpv4List(newServers.value);
  if (!name || !servers.length)
    return;
  customProfiles.value = [...customProfiles.value, { id: `custom-${Date.now()}`, name, servers }];
  newName.value = '';
  newServers.value = '';
  showAdd.value = false;
  saveData();
}

function removeCustomProfile(id: string): void {
  customProfiles.value = customProfiles.value.filter(p => p.id !== id);
  saveData();
}

onMounted(async () => {
  loadData();
  await loadServices();
  await loadCurrentDns();
});
</script>

<template>
  <div class="pl-root">
    <div class="pl-toolbar">
      <span class="pl-chip">{{ $t('dns.networkService') }}</span>
      <AppSelect v-model="selectedService" :options="serviceOptions" size="sm" @change="onServiceChange" />
      <span class="pl-grow" />
      <button type="button" class="pl-btn" :disabled="testing" @click="testAllProfiles">
        <Gauge :size="14" />
        {{ $t('dns.testAll') }}
      </button>
      <button type="button" class="pl-btn" :disabled="flushing" @click="flushCache">
        <RefreshCw :size="14" />
        {{ $t('dns.flushCache') }}
      </button>
    </div>

    <div class="pl-pad">
      <div class="pl-list">
        <div
          v-for="row in rows"
          :key="row.profile.id"
          class="pl-item dns-row"
          :class="{ on: row.active }"
          role="radio"
          tabindex="0"
          :aria-checked="row.active"
          @click="applyProfile(row.profile)"
          @keydown.enter="applyProfile(row.profile)"
        >
          <span class="dns-radio" :class="{ on: row.active }"><Check v-if="row.active" :size="10" /></span>
          <div class="dns-text">
            <b>{{ row.profile.name }}</b>
            <small>{{ row.text }}</small>
          </div>
          <span v-if="typeof row.ms === 'number'" class="pl-chip" :class="row.tone">{{ row.ms }} ms</span>
          <span v-else-if="row.ms === null" class="pl-chip bad">{{ $t('dns.timeout') }}</span>
          <button
            v-if="!row.profile.builtin"
            type="button"
            class="pl-ibtn"
            :title="$t('common.delete')"
            @click.stop="removeCustomProfile(row.profile.id)"
          >
            <Trash2 :size="14" />
          </button>
        </div>
      </div>

      <div class="dns-add">
        <button type="button" class="pl-btn ghost" @click="showAdd = !showAdd">
          <Plus :size="14" />
          {{ $t('dns.customProfiles') }}
        </button>
        <div v-if="showAdd" class="pl-line">
          <input v-model="newName" class="pl-input" :placeholder="$t('dns.profileName')">
          <input v-model="newServers" class="pl-input mono" :placeholder="$t('dns.serversPlaceholder')">
          <button
            type="button"
            class="pl-btn primary"
            :disabled="!newName.trim() || !parseIpv4List(newServers).length"
            @click="addCustomProfile"
          >
            {{ $t('common.save') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dns-row {
  cursor: pointer;
}
.dns-radio {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--color-border);
  color: var(--color-btn-primary-fg);
}
.dns-radio.on {
  background: var(--color-accent);
  box-shadow: none;
}
.dns-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.dns-text b {
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
}
.dns-text small {
  color: var(--color-text-tertiary);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}
.dns-add {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
</style>
