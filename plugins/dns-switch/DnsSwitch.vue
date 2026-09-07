<!-- @author ixxxxoooo -->
<!-- DNS 切换 — macOS 网络服务 DNS 一键切换 -->
<script setup lang="ts">
import { ref, computed, onMounted, inject, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { RefreshCw, Plus, Trash2, Check, Loader2 } from 'lucide-vue-next';
import { logger } from '@/utils/logger';

const { t } = useI18n();

/** DNS 方案 */
interface DnsProfile {
  id: string;
  name: string;
  servers: string[];
  builtin?: boolean;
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
  if (!currentDns.value.length) return t('dns.systemDefault');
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
  if (!text || text.includes("aren't any DNS Servers")) return [];
  return text.split('\n').map(l => l.trim()).filter(Boolean);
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
  } catch (e) {
    logger.error('dns-switch', '获取网络服务失败', e);
  }
}

/** 读取当前 DNS */
async function loadCurrentDns() {
  if (!selectedService.value) return;
  loading.value = true;
  try {
    const result = await fasty.execCommand('networksetup', [
      '-getdnsservers',
      selectedService.value,
    ]);
    currentDns.value = parseDnsServers(result.stdout);
    matchActiveProfile();
  } catch (e) {
    logger.error('dns-switch', '读取 DNS 失败', e);
    currentDns.value = [];
  } finally {
    loading.value = false;
  }
}

/** 匹配当前 DNS 对应方案 */
function matchActiveProfile() {
  const current = currentDns.value;
  const matched = allProfiles.value.find(p => {
    if (p.servers.length === 0 && current.length === 0) return true;
    if (p.servers.length !== current.length) return false;
    return p.servers.every((s, i) => s === current[i]);
  });
  activeProfileId.value = matched?.id ?? null;
}

/**
 * 切换 DNS 方案
 * @param profile DNS 方案
 */
async function applyProfile(profile: DnsProfile) {
  if (!selectedService.value || switching.value) return;
  switching.value = true;
  try {
    const service = selectedService.value.replace(/"/g, '\\"');
    let cmd: string;
    if (profile.servers.length === 0) {
      cmd = `networksetup -setdnsservers "${service}" Empty`;
    } else {
      const servers = profile.servers.join(' ');
      cmd = `networksetup -setdnsservers "${service}" ${servers}`;
    }
    const script = `do shell script "${cmd}" with administrator privileges`;
    await fasty.execCommand('osascript', ['-e', script]);
    activeProfileId.value = profile.id;
    await loadCurrentDns();
  } catch (e) {
    logger.error('dns-switch', '切换 DNS 失败', e);
  } finally {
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
  if (!name || !servers.length) return;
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
  if (activeProfileId.value === id) activeProfileId.value = null;
  saveData();
}

/** 方案 DNS 显示 */
function profileDnsText(profile: DnsProfile): string {
  if (!profile.servers.length) return t('dns.dhcpAuto');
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
        :class="['profile-card', { active: isActive(profile) }]"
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
        <button class="add-btn" @click="showAdd = !showAdd"><Plus :size="13" /> {{ $t('dns.add') }}</button>
      </div>

      <div v-if="showAdd" class="add-panel">
        <input v-model="newName" class="input" :placeholder="$t('dns.profileName')" />
        <input v-model="newServers" class="input" :placeholder="$t('dns.serversPlaceholder')" />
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
.dns-switch {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  padding: 10px;
  gap: 10px;
}

.label {
  font-size: 10px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.top-bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.service-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.service-row :deep(.app-select) {
  flex: 1;
  min-width: 0;
}

.service-sel {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 12px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
  cursor: pointer;
}

.service-sel:focus {
  border-color: var(--color-accent);
}

.refresh-btn {
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.refresh-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
}

.refresh-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.current-dns {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
}

.dns-value {
  font-size: 12px;
  font-family: 'SF Mono', Menlo, monospace;
  color: var(--color-text-primary);
}

.profile-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.profile-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  cursor: pointer;
  text-align: left;
  transition: all 0.12s;
}

.profile-card:hover:not(:disabled) {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 4%, var(--color-bg-primary));
}

.profile-card.active {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}

.profile-card:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.check-icon {
  color: var(--color-accent);
}

.card-dns {
  font-size: 10px;
  font-family: 'SF Mono', Menlo, monospace;
  color: var(--color-text-tertiary);
}

.custom-section {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.custom-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.add-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-accent);
  font-size: 10px;
  cursor: pointer;
}

.add-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
}

.add-panel {
  display: flex;
  gap: 6px;
  padding: 8px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-md);
}

.input {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 11px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
  min-width: 0;
}

.input:focus {
  border-color: var(--color-accent);
}

.btn {
  padding: 5px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
  flex-shrink: 0;
}

.btn.primary {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.btn.primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.custom-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.custom-item {
  display: flex;
  align-items: center;
  gap: 4px;
}

.custom-apply {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  cursor: pointer;
  text-align: left;
}

.custom-apply:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
}

.custom-apply:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.custom-name {
  font-size: 11px;
  color: var(--color-text-primary);
}

.custom-dns {
  font-size: 10px;
  font-family: 'SF Mono', Menlo, monospace;
  color: var(--color-text-tertiary);
}

.del-btn {
  width: 24px;
  height: 24px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.del-btn:hover {
  background: var(--color-error);
  color: #fff;
}
</style>
