<!-- @author ixxxxoooo -->
<!-- DNS 切换 — macOS 网络服务 DNS 一键切换 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import { Check, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();

/** DNS 方案 */
interface DnsProfile {
  id: string
  name: string
  servers: string[]
  builtin?: boolean
}

/** 内置 DNS 方案 */
const builtinProfiles = computed<DnsProfile[]>(() => [
  { id: 'google', name: 'Google', servers: ['8.8.8.8', '8.8.4.4'], builtin: true },
  { id: 'cloudflare', name: 'Cloudflare', servers: ['1.1.1.1', '1.0.0.1'], builtin: true },
  { id: 'ali', name: t('dns.builtinAli'), servers: ['223.5.5.5', '223.6.6.6'], builtin: true },
  { id: 'tencent', name: t('dns.builtinTencent'), servers: ['119.29.29.29', '182.254.116.116'], builtin: true },
  { id: '114', name: t('dns.builtin114'), servers: ['114.114.114.114'], builtin: true },
  { id: 'dhcp', name: t('dns.restoreDefault'), servers: [], builtin: true },
]);

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Ref<Record<string, any>>>('pluginData');
const services = ref<string[]>([]);
const selectedService = ref('');
const currentDns = ref<string[]>([]);
const customProfiles = ref<DnsProfile[]>([]);
const loading = ref(false);
const switching = ref(false);
const activeProfileId = ref<string | null>(null);
const showAdd = ref(false);
const newName = ref('');
const newServers = ref('');

/** 全部方案（内置 + 自定义） */
const allProfiles = computed(() => [...builtinProfiles.value, ...customProfiles.value]);

/** 当前 DNS 显示文本 */
const currentDnsText = computed(() => {
  if (!currentDns.value.length)
    return t('dns.systemDefault');
  return currentDns.value.join(' · ');
});

/** 加载持久化数据 */
function loadData() {
  if (pluginData?.value?.profiles) {
    customProfiles.value = pluginData.value.profiles;
  }
  if (pluginData?.value?.selectedService) {
    selectedService.value = pluginData.value.selectedService;
  }
}

/** 保存到 pluginData */
function saveData() {
  if (pluginData?.value) {
    pluginData.value.profiles = customProfiles.value;
    pluginData.value.selectedService = selectedService.value;
  }
}

/**
 * 解析 networksetup -listallnetworkservices 输出
 * @param stdout 命令输出
 */
function parseNetworkServices(stdout: string): string[] {
  return stdout
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('*') && !l.startsWith('An asterisk'));
}

/**
 * 解析 networksetup -getdnsservers 输出
 * @param stdout 命令输出
 */
function parseDnsServers(stdout: string): string[] {
  const text = stdout.trim();
  if (!text || text.includes('aren\'t any DNS Servers'))
    return [];
  return text
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
}

/** 列出网络服务 */
async function loadServices() {
  try {
    const result = await fasty.execCommand('networksetup', ['-listallnetworkservices']);
    services.value = parseNetworkServices(result.stdout);
    if (!selectedService.value && services.value.length) {
      selectedService.value = services.value.find(s => s === 'Wi-Fi') ?? services.value[0];
      saveData();
    }
  }
  catch (e) {
    logger.error('dns-switch', '获取网络服务失败', e);
  }
}

/** 读取当前 DNS */
async function loadCurrentDns() {
  if (!selectedService.value)
    return;
  loading.value = true;
  try {
    const result = await fasty.execCommand('networksetup', ['-getdnsservers', selectedService.value]);
    currentDns.value = parseDnsServers(result.stdout);
    matchActiveProfile();
  }
  catch (e) {
    logger.error('dns-switch', '读取 DNS 失败', e);
    currentDns.value = [];
  }
  finally {
    loading.value = false;
  }
}

/** 匹配当前 DNS 对应方案 */
function matchActiveProfile() {
  const current = currentDns.value;
  const matched = allProfiles.value.find((p) => {
    if (p.servers.length === 0 && current.length === 0)
      return true;
    if (p.servers.length !== current.length)
      return false;
    return p.servers.every((s, i) => s === current[i]);
  });
  activeProfileId.value = matched?.id ?? null;
}

/**
 * 切换 DNS 方案
 * @param profile DNS 方案
 */
async function applyProfile(profile: DnsProfile) {
  if (!selectedService.value || switching.value)
    return;
  switching.value = true;
  try {
    const service = selectedService.value.replace(/"/g, '\\"');
    let cmd: string;
    if (profile.servers.length === 0) {
      cmd = `networksetup -setdnsservers "${service}" Empty`;
    }
    else {
      const servers = profile.servers.join(' ');
      cmd = `networksetup -setdnsservers "${service}" ${servers}`;
    }
    const script = `do shell script "${cmd}" with administrator privileges`;
    await fasty.execCommand('osascript', ['-e', script]);
    activeProfileId.value = profile.id;
    await loadCurrentDns();
  }
  catch (e) {
    logger.error('dns-switch', '切换 DNS 失败', e);
  }
  finally {
    switching.value = false;
  }
}

/** 刷新全部状态 */
async function refresh() {
  await loadServices();
  await loadCurrentDns();
}

/** 切换网络服务 */
async function onServiceChange() {
  saveData();
  await loadCurrentDns();
}

/** 添加自定义方案 */
function addCustomProfile() {
  const name = newName.value.trim();
  const servers = newServers.value
    .split(/[,，\s]+/)
    .map(s => s.trim())
    .filter(s => /^\d+\.\d+\.\d+\.\d+$/.test(s));
  if (!name || !servers.length)
    return;
  customProfiles.value.push({
    id: `custom-${Date.now()}`,
    name,
    servers,
  });
  newName.value = '';
  newServers.value = '';
  showAdd.value = false;
  saveData();
}

/** 删除自定义方案 */
function removeCustomProfile(id: string) {
  customProfiles.value = customProfiles.value.filter(p => p.id !== id);
  if (activeProfileId.value === id)
    activeProfileId.value = null;
  saveData();
}

/** 方案 DNS 显示 */
function profileDnsText(profile: DnsProfile): string {
  if (!profile.servers.length)
    return t('dns.dhcpAuto');
  return profile.servers.join(' · ');
}

/** 判断方案是否为当前激活 */
function isActive(profile: DnsProfile): boolean {
  return activeProfileId.value === profile.id;
}

onMounted(async () => {
  loadData();
  await refresh();
});
</script>

<template>
  <div class="dns-switch">
    <!-- 顶部：网络服务 + 当前 DNS -->
    <div class="top-bar">
      <div class="service-row">
        <label class="label">{{ $t('dns.networkService') }}</label>
        <AppSelect
          v-model="selectedService"
          :options="services.map((s) => ({ value: s, label: s }))"
          size="sm"
          @change="onServiceChange"
        />
        <button class="refresh-btn" :title="$t('common.refresh')" :disabled="loading || switching" @click="refresh">
          <Loader2 v-if="loading" :size="13" class="spin" />
          <RefreshCw v-else :size="13" />
        </button>
      </div>
      <div class="current-dns">
        <span class="label">{{ $t('dns.current') }}</span>
        <span class="dns-value">{{ currentDnsText }}</span>
      </div>
    </div>

    <!-- 方案卡片 -->
    <div class="profile-grid">
      <button
        v-for="profile in allProfiles"
        :key="profile.id"
        class="profile-card" :class="[{ active: isActive(profile) }]"
        :disabled="switching"
        @click="applyProfile(profile)"
      >
        <div class="card-head">
          <span class="card-name">{{ profile.name }}</span>
          <Check v-if="isActive(profile)" :size="13" class="check-icon" />
        </div>
        <span class="card-dns">{{ profileDnsText(profile) }}</span>
      </button>
    </div>

    <!-- 自定义方案 -->
    <div class="custom-section">
      <div class="custom-head">
        <span class="section-title">{{ $t('dns.customProfiles') }}</span>
        <button class="add-btn" @click="showAdd = !showAdd">
          <Plus :size="13" /> {{ $t('dns.add') }}
        </button>
      </div>

      <div v-if="showAdd" class="add-panel">
        <input v-model="newName" class="input" :placeholder="$t('dns.profileName')">
        <input v-model="newServers" class="input" :placeholder="$t('dns.serversPlaceholder')">
        <button class="btn primary" :disabled="!newName.trim() || !newServers.trim()" @click="addCustomProfile">
          {{ $t('common.save') }}
        </button>
      </div>

      <div v-if="customProfiles.length" class="custom-list">
        <div v-for="p in customProfiles" :key="p.id" class="custom-item">
          <button class="custom-apply" :disabled="switching" @click="applyProfile(p)">
            <span class="custom-name">{{ p.name }}</span>
            <span class="custom-dns">{{ profileDnsText(p) }}</span>
          </button>
          <button class="del-btn" :title="$t('common.delete')" @click="removeCustomProfile(p.id)">
            <Trash2 :size="12" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './DnsSwitch.css';
</style>
