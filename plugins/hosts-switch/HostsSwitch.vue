<!-- @author ixxxxoooo -->
<!-- Hosts 切换 — 管理多套 hosts 方案，一键切换 -->
<script setup lang="ts">
import { ref, onMounted, computed, inject, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { Plus, Trash2, Save, ChevronDown, ChevronRight, Play } from 'lucide-vue-next';
import { logger } from '@/utils/logger';

const { t } = useI18n();

interface HostsScheme {
  id: string;
  name: string;
  content: string;
  enabled: boolean;
  createdAt: number;
}

const pluginData = inject<Ref<Record<string, any>>>('pluginData');
const schemes = ref<HostsScheme[]>([]);
const currentHosts = ref('');
const selectedId = ref<string | null>(null);
const editName = ref('');
const editContent = ref('');
const showSystemPreview = ref(false);
const isApplying = ref(false);

/** 默认 hosts 模板 */
const defaultContent = computed(() => t('hosts.defaultContent'));

/** 加载插件数据 */
function loadData() {
  if (pluginData?.value?.schemes) {
    schemes.value = pluginData.value.schemes;
  }
}

/** 持久化方案列表 */
function saveData() {
  if (pluginData?.value) {
    pluginData.value.schemes = schemes.value;
  }
}

/** 统计方案有效记录数（非空、非注释行） */
function countRecords(content: string): number {
  return content.split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).length;
}

/** 当前选中的方案 */
const selectedScheme = computed(() =>
  schemes.value.find(s => s.id === selectedId.value) ?? null,
);

/** 读取系统 /etc/hosts */
async function readSystemHosts(): Promise<string> {
  try {
    const result = await fasty.execCommand('cat', ['/etc/hosts']);
    return result.stdout;
  } catch {
    return '';
  }
}

/** 写入系统 /etc/hosts — 需要 sudo，使用 osascript 提权 */
async function writeSystemHosts(content: string) {
  const escaped = content.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = `do shell script "echo \\"${escaped}\\" > /etc/hosts" with administrator privileges`;
  await fasty.execCommand('osascript', ['-e', script]);
}

/** 刷新 DNS 缓存 */
async function flushDns() {
  try {
    const script = 'do shell script "dscacheutil -flushcache && killall -HUP mDNSResponder 2>/dev/null || true" with administrator privileges';
    await fasty.execCommand('osascript', ['-e', script]);
  } catch { /* 忽略 DNS 刷新失败 */ }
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
  if (!s) return;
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
  if (!scheme) return;
  if (!confirm(t('hosts.deleteConfirm', { name: scheme.name }))) return;
  schemes.value = schemes.value.filter(s => s.id !== id);
  if (selectedId.value === id) {
    selectedId.value = schemes.value[0]?.id ?? null;
    if (selectedScheme.value) selectScheme(selectedScheme.value);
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
  } catch (e) {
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
  await writeSystemHosts(base + enabledContent);
  await flushDns();
  currentHosts.value = await readSystemHosts();
}

/** 保存并应用到系统 */
async function saveAndApply() {
  syncEditToScheme();
  saveData();
  isApplying.value = true;
  try {
    await applySchemes();
  } catch (e) {
    logger.error('hosts-switch', '应用失败', e);
  } finally {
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
          :class="['scheme-item', { active: selectedId === s.id, enabled: s.enabled }]"
          @click="selectScheme(s)"
        >
          <div class="scheme-row">
            <span class="scheme-name">{{ s.name }}</span>
            <label class="switch" @click.stop>
              <input
                type="checkbox"
                :checked="s.enabled"
                @change="toggleScheme(s, ($event.target as HTMLInputElement).checked)"
              />
              <span class="switch-track" />
            </label>
          </div>
          <span class="scheme-meta">{{ $t('hosts.recordCount', { n: countRecords(s.content) }) }}</span>
        </div>
        <div v-if="!schemes.length" class="empty-hint">{{ $t('hosts.noSchemes') }}</div>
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
          <input
            v-model="editName"
            class="name-input"
            :placeholder="$t('hosts.groupName')"
            @blur="saveCurrentScheme"
          />
          <div class="toolbar-actions">
            <button
              class="icon-action del"
              :title="$t('hosts.deleteScheme')"
              @click="removeScheme(selectedScheme.id)"
            >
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
.hosts-switch {
  display: flex;
  height: 100%;
  overflow: hidden;
  background: var(--color-bg-primary);
}

/* ---- 左侧方案列表 ---- */
.sidebar {
  width: 200px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--color-border-light);
}

.sidebar-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.sidebar-count {
  font-size: 10px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-tertiary);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
}

.scheme-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}

.scheme-item {
  padding: 8px 10px;
  border-radius: var(--radius-md);
  cursor: pointer;
  margin-bottom: 2px;
  border: 1px solid transparent;
  transition: background 0.1s, border-color 0.1s;
}

.scheme-item:hover {
  background: var(--color-bg-tertiary);
}

.scheme-item.active {
  background: var(--color-bg-primary);
  border-color: var(--color-border);
}

.scheme-item.enabled .scheme-name {
  color: var(--color-success);
}

.scheme-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.scheme-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.scheme-meta {
  font-size: 10px;
  color: var(--color-text-tertiary);
  margin-top: 2px;
  display: block;
}

/* 开关 */
.switch {
  position: relative;
  width: 28px;
  height: 16px;
  flex-shrink: 0;
  cursor: pointer;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.switch-track {
  position: absolute;
  inset: 0;
  background: var(--color-border);
  border-radius: 8px;
  transition: background 0.15s;
}

.switch-track::after {
  content: '';
  position: absolute;
  width: 12px;
  height: 12px;
  left: 2px;
  top: 2px;
  background: #fff;
  border-radius: 50%;
  transition: transform 0.15s;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
}

.switch input:checked + .switch-track {
  background: var(--color-success);
}

.switch input:checked + .switch-track::after {
  transform: translateX(12px);
}

.new-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: 8px;
  padding: 7px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
  flex-shrink: 0;
}

.new-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 5%, transparent);
}

.empty-hint {
  text-align: center;
  padding: 24px 8px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

/* ---- 右侧编辑区 ---- */
.editor-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.system-preview {
  flex-shrink: 0;
  border-bottom: 1px solid var(--color-border-light);
}

.preview-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  padding: 6px 12px;
  border: none;
  background: var(--color-bg-secondary);
  color: var(--color-text-tertiary);
  font-size: 11px;
  cursor: pointer;
  text-align: left;
}

.preview-toggle:hover {
  color: var(--color-text-secondary);
}

.preview-content {
  margin: 0;
  padding: 8px 12px;
  max-height: 120px;
  overflow: auto;
  font-size: 10px;
  font-family: 'SF Mono', Menlo, monospace;
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  white-space: pre-wrap;
  word-break: break-all;
  border-top: 1px solid var(--color-border-light);
}

.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.name-input {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 500;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
}

.name-input:focus {
  border-color: var(--color-accent);
}

.toolbar-actions {
  display: flex;
  gap: 4px;
}

.icon-action {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-action:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}

.icon-action.del:hover {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
}

.content-editor {
  flex: 1;
  margin: 0;
  padding: 10px 12px;
  border: none;
  resize: none;
  font-size: 12px;
  font-family: 'SF Mono', Menlo, monospace;
  line-height: 1.5;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
  min-height: 0;
}

.editor-footer {
  display: flex;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
}

.btn:hover {
  background: var(--color-bg-tertiary);
}

.btn.primary {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.btn.primary:hover {
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.empty-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--color-text-tertiary);
  font-size: 12px;
}
</style>
