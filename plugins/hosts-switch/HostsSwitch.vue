<!-- @author ixxxxoooo -->
<!-- Hosts 切换 — 管理多套 hosts 方案，一键切换 -->
<script setup lang="ts">
import type { CommandResult } from '@/types';
import { ChevronDown, ChevronRight, Play, Plus, Save, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();

interface HostsScheme {
  id: string
  name: string
  content: string
  enabled: boolean
  createdAt: number
}

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});
const schemes = ref<HostsScheme[]>([]);
const currentHosts = ref('');
const selectedId = ref<string | null>(null);
const editName = ref('');
const editContent = ref('');
const showSystemPreview = ref(false);
const isApplying = ref(false);
const applyError = ref('');

/** 默认 hosts 模板 */
const defaultContent = computed(() => t('hosts.defaultContent'));

/** 加载插件数据 */
function loadData() {
  if (pluginData?.schemes) {
    schemes.value = pluginData.schemes;
  }
}

/** 持久化方案列表 */
function saveData() {
  pluginData.schemes = schemes.value;
}

/** 统计方案有效记录数（非空、非注释行） */
function countRecords(content: string): number {
  return content.split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).length;
}

/** 当前选中的方案 */
const selectedScheme = computed(() => schemes.value.find(s => s.id === selectedId.value) ?? null);

/** 读取系统 /etc/hosts */
async function readSystemHosts(): Promise<string> {
  try {
    const result = await fasty.execCommand('cat', ['/etc/hosts']);
    return result.stdout;
  }
  catch (e: unknown) {
    logger.debug('hosts-switch', '读取 hosts 文件失败', e);
    return '';
  }
}

/** UTF-8 安全的 base64 — 避免内容中的引号/换行/中文破坏 AppleScript 与 shell */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * 写入 /etc/hosts 并刷新 DNS —— 合并为「单次提权」，只弹一次密码框
 * 内容经 base64 传递，彻底规避引号、换行、中文带来的转义问题
 */
async function applyToSystem(content: string): Promise<void> {
  const b64 = toBase64(content);
  const shell
    = `echo '${b64}' | openssl base64 -d -A > /etc/hosts`
      + ' && dscacheutil -flushcache'
      + '; killall -HUP mDNSResponder 2>/dev/null; true';
  const script = `do shell script "${shell}" with administrator privileges`;
  const result = (await fasty.execCommand('osascript', ['-e', script])) as CommandResult;
  if (result.exit_code !== 0) {
    throw new Error(result.stderr.trim() || `osascript 退出码 ${result.exit_code}`);
  }
}

/** 选中方案并加载到编辑区 */
function selectScheme(scheme: HostsScheme) {
  selectedId.value = scheme.id;
  editName.value = scheme.name;
  editContent.value = scheme.content;
}

/** 同步编辑内容到当前方案对象 */
function syncEditToScheme() {
  const s = selectedScheme.value;
  if (!s)
    return;
  s.name = editName.value.trim() || s.name;
  s.content = editContent.value;
}

/** 保存当前方案（不写入系统） */
function saveCurrentScheme() {
  syncEditToScheme();
  saveData();
}

/** 新建方案 */
function createScheme() {
  const scheme: HostsScheme = {
    id: `scheme-${Date.now()}`,
    name: t('hosts.defaultSchemeName', { n: schemes.value.length + 1 }),
    content: defaultContent.value,
    enabled: false,
    createdAt: Date.now(),
  };
  schemes.value.push(scheme);
  saveData();
  selectScheme(scheme);
}

/** 删除方案（需确认） */
function removeScheme(id: string) {
  const scheme = schemes.value.find(s => s.id === id);
  if (!scheme)
    return;
  if (!confirm(t('hosts.deleteConfirm', { name: scheme.name })))
    return;
  schemes.value = schemes.value.filter(s => s.id !== id);
  if (selectedId.value === id) {
    selectedId.value = schemes.value[0]?.id ?? null;
    if (selectedScheme.value) {
      selectScheme(selectedScheme.value);
    }
    else {
      editName.value = '';
      editContent.value = '';
    }
  }
  saveData();
}

/** 切换方案启用状态并应用到系统 */
async function toggleScheme(scheme: HostsScheme, enabled: boolean) {
  const prev = scheme.enabled;
  try {
    scheme.enabled = enabled;
    await applySchemes();
    saveData();
  }
  catch (e) {
    scheme.enabled = prev;
    logger.error('hosts-switch', '切换失败', e);
  }
}

/** 将所有启用的方案合并写入系统 hosts */
async function applySchemes() {
  const base = '# Hosts managed by Fasty\n# 请勿手动编辑此区域\n\n127.0.0.1\tlocalhost\n::1\t\tlocalhost\n\n';
  const enabledContent = schemes.value
    .filter(s => s.enabled)
    .map(s => `# === ${s.name} ===\n${s.content}\n`)
    .join('\n');
  await applyToSystem(base + enabledContent);
  currentHosts.value = await readSystemHosts();
}

/** 保存并应用到系统（自动启用当前方案，否则会被 enabled 过滤掉） */
async function saveAndApply() {
  syncEditToScheme();
  const scheme = selectedScheme.value;
  if (scheme)
    scheme.enabled = true;
  saveData();
  isApplying.value = true;
  applyError.value = '';
  try {
    await applySchemes();
  }
  catch (e: unknown) {
    applyError.value = e instanceof Error ? e.message : String(e);
    logger.error('hosts-switch', '应用失败', e);
  }
  finally {
    isApplying.value = false;
  }
}

/** 选中项变化时同步编辑区 */
watch(selectedId, (id) => {
  const s = schemes.value.find(x => x.id === id);
  if (s) {
    editName.value = s.name;
    editContent.value = s.content;
  }
});

onMounted(async () => {
  loadData();
  currentHosts.value = await readSystemHosts();
  if (schemes.value.length) {
    selectScheme(schemes.value[0]);
  }
});
</script>

<template>
  <div class="hosts-switch">
    <!-- 左侧：方案列表 -->
    <aside class="sidebar">
      <div class="sidebar-header">
        <span class="sidebar-title">{{ $t('hosts.schemes') }}</span>
        <span class="sidebar-count">{{ schemes.length }}</span>
      </div>
      <div class="scheme-list">
        <div
          v-for="s in schemes"
          :key="s.id"
          class="scheme-item"
          :class="[{ active: selectedId === s.id, enabled: s.enabled }]"
          @click="selectScheme(s)"
        >
          <div class="scheme-row">
            <span class="scheme-name">{{ s.name }}</span>
            <label class="switch" @click.stop>
              <input
                type="checkbox"
                :checked="s.enabled"
                @change="toggleScheme(s, ($event.target as HTMLInputElement).checked)"
              >
              <span class="switch-track" />
            </label>
          </div>
          <span class="scheme-meta">{{ $t('hosts.recordCount', { n: countRecords(s.content) }) }}</span>
        </div>
        <div v-if="!schemes.length" class="empty-hint">
          {{ $t('hosts.noSchemes') }}
        </div>
      </div>
      <button class="new-btn" @click="createScheme">
        <Plus :size="14" /> {{ $t('hosts.newScheme') }}
      </button>
    </aside>

    <!-- 右侧：编辑区 -->
    <main class="editor-panel">
      <!-- 系统 hosts 只读预览（可折叠） -->
      <div class="system-preview">
        <button class="preview-toggle" @click="showSystemPreview = !showSystemPreview">
          <ChevronDown v-if="showSystemPreview" :size="14" />
          <ChevronRight v-else :size="14" />
          <span>{{ $t('hosts.currentSystemHosts') }}</span>
        </button>
        <pre v-if="showSystemPreview" class="preview-content">{{ currentHosts || $t('hosts.unreadable') }}</pre>
      </div>

      <template v-if="selectedScheme">
        <div class="editor-toolbar">
          <input v-model="editName" class="name-input" :placeholder="$t('hosts.groupName')" @blur="saveCurrentScheme">
          <div class="toolbar-actions">
            <button class="icon-action del" :title="$t('hosts.deleteScheme')" @click="removeScheme(selectedScheme.id)">
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
        <textarea
          v-model="editContent"
          class="content-editor"
          spellcheck="false"
          :placeholder="$t('hosts.contentPlaceholder')"
        />
        <div class="editor-footer">
          <span v-if="applyError" class="apply-error">{{ applyError }}</span>
          <button class="btn" @click="saveCurrentScheme">
            <Save :size="13" /> {{ $t('common.save') }}
          </button>
          <button class="btn primary" :disabled="isApplying" @click="saveAndApply">
            <Play :size="13" /> {{ isApplying ? $t('hosts.applying') : $t('hosts.saveAndApply') }}
          </button>
        </div>
      </template>

      <div v-else class="empty-editor">
        <p>{{ $t('hosts.emptyEditor') }}</p>
        <button class="btn primary" @click="createScheme">
          <Plus :size="13" /> {{ $t('hosts.newScheme') }}
        </button>
      </div>
    </main>
  </div>
</template>

<style scoped>
@import './HostsSwitch.css';
</style>
