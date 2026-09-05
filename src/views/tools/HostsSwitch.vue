<!-- @author ygw -->
<!-- Hosts 切换 — 管理多套 hosts 方案，一键切换 -->
<script setup lang="ts">
import { ref, onMounted, computed, inject, type Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { Plus, Trash2, Check, Copy, Edit3, Power, PowerOff, Save, X } from 'lucide-vue-next';
import { logger } from '@/utils/logger';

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
const editingId = ref<string | null>(null);
const editContent = ref('');
const editName = ref('');
const showAdd = ref(false);
const newName = ref('');
const newContent = ref('');
const copied = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 加载数据 */
function loadData() {
  if (pluginData?.value?.schemes) {
    schemes.value = pluginData.value.schemes;
  }
}

function saveData() {
  if (pluginData?.value) {
    pluginData.value.schemes = schemes.value;
  }
}

/** 读取系统 /etc/hosts */
async function readSystemHosts(): Promise<string> {
  try {
    const result = await invoke<{ stdout: string }>('exec_command', {
      cmd: 'cat',
      args: ['/etc/hosts'],
    });
    return result.stdout;
  } catch { return ''; }
}

/** 写入系统 /etc/hosts — 需要 sudo，使用 osascript 提权 */
async function writeSystemHosts(content: string) {
  const escaped = content.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = `do shell script "echo \\"${escaped}\\" > /etc/hosts" with administrator privileges`;
  await invoke('exec_command', { cmd: 'osascript', args: ['-e', script] });
}

/** 刷新 DNS 缓存 */
async function flushDns() {
  try {
    const script = 'do shell script "dscacheutil -flushcache && killall -HUP mDNSResponder 2>/dev/null || true" with administrator privileges';
    await invoke('exec_command', { cmd: 'osascript', args: ['-e', script] });
  } catch {}
}

/** 添加方案 */
function addScheme() {
  if (!newName.value.trim()) return;
  schemes.value.push({
    id: `scheme-${Date.now()}`,
    name: newName.value.trim(),
    content: newContent.value || '# 在此添加 hosts 记录\n# 格式：IP 域名\n# 例如：127.0.0.1 example.com\n',
    enabled: false,
    createdAt: Date.now(),
  });
  newName.value = '';
  newContent.value = '';
  showAdd.value = false;
  saveData();
}

/** 删除方案 */
function removeScheme(id: string) {
  schemes.value = schemes.value.filter(s => s.id !== id);
  saveData();
}

/** 切换方案启用状态并应用到系统 */
async function toggleScheme(scheme: HostsScheme) {
  try {
    scheme.enabled = !scheme.enabled;
    await applySchemes();
    saveData();
  } catch (e) {
    scheme.enabled = !scheme.enabled;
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

/** 编辑方案 */
function startEdit(scheme: HostsScheme) {
  editingId.value = scheme.id;
  editName.value = scheme.name;
  editContent.value = scheme.content;
}
function saveEdit() {
  const s = schemes.value.find(s => s.id === editingId.value);
  if (s) {
    s.name = editName.value.trim() || s.name;
    s.content = editContent.value;
    saveData();
  }
  editingId.value = null;
}
function cancelEdit() { editingId.value = null; }

function showCopied(id: string) {
  copied.value = id;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copied.value = ''), 1200);
}

async function copyContent(text: string, id: string) {
  try { await navigator.clipboard.writeText(text); showCopied(id); } catch {}
}

const enabledCount = computed(() => schemes.value.filter(s => s.enabled).length);

onMounted(async () => {
  loadData();
  currentHosts.value = await readSystemHosts();
});
</script>

<template>
  <div class="hosts-switch">
    <!-- 头部 -->
    <div class="header">
      <span class="stat">{{ schemes.length }} 个方案 · {{ enabledCount }} 个启用</span>
      <button class="add-btn" @click="showAdd = !showAdd"><Plus :size="14" /> 新增</button>
    </div>

    <!-- 新增面板 -->
    <div v-if="showAdd" class="add-panel">
      <input v-model="newName" class="input" placeholder="方案名称" @keydown.enter="addScheme" />
      <textarea v-model="newContent" class="textarea" placeholder="127.0.0.1 example.com" rows="4" />
      <div class="add-actions">
        <button class="btn primary" @click="addScheme" :disabled="!newName.trim()"><Plus :size="13" /> 添加</button>
        <button class="btn" @click="showAdd = false"><X :size="13" /> 取消</button>
      </div>
    </div>

    <!-- 编辑面板 -->
    <div v-if="editingId" class="edit-panel">
      <input v-model="editName" class="input" placeholder="方案名称" />
      <textarea v-model="editContent" class="textarea" rows="10" />
      <div class="add-actions">
        <button class="btn primary" @click="saveEdit"><Save :size="13" /> 保存</button>
        <button class="btn" @click="cancelEdit"><X :size="13" /> 取消</button>
      </div>
    </div>

    <!-- 方案列表 -->
    <div v-if="!editingId" class="scheme-list">
      <div v-for="s in schemes" :key="s.id" :class="['scheme-item', { enabled: s.enabled }]">
        <button class="toggle-btn" :class="{ on: s.enabled }" @click="toggleScheme(s)" :title="s.enabled ? '点击禁用' : '点击启用'">
          <Power v-if="s.enabled" :size="14" /><PowerOff v-else :size="14" />
        </button>
        <div class="scheme-info">
          <span class="scheme-name">{{ s.name }}</span>
          <span class="scheme-lines">{{ s.content.split('\n').filter(l => l.trim() && !l.startsWith('#')).length }} 条记录</span>
        </div>
        <button class="icon-btn" @click="startEdit(s)" title="编辑"><Edit3 :size="12" /></button>
        <button class="icon-btn" @click="copyContent(s.content, s.id)" title="复制">
          <Check v-if="copied === s.id" :size="12" class="ok" /><Copy v-else :size="12" />
        </button>
        <button class="icon-btn del" @click="removeScheme(s.id)" title="删除"><Trash2 :size="12" /></button>
      </div>
      <div v-if="!schemes.length" class="empty">暂无方案，点击上方"新增"创建</div>
    </div>
  </div>
</template>

<style scoped>
.hosts-switch { display: flex; flex-direction: column; height: 100%; overflow: hidden; padding: 10px; gap: 8px; }
.header { display: flex; align-items: center; justify-content: space-between; }
.stat { font-size: 11px; color: var(--color-text-tertiary); }
.add-btn { display: flex; align-items: center; gap: 4px; padding: 4px 10px; border: 1px solid var(--color-accent); border-radius: var(--radius-sm); background: transparent; color: var(--color-accent); font-size: 11px; cursor: pointer; }
.add-btn:hover { background: color-mix(in srgb, var(--color-accent) 8%, transparent); }
.add-panel, .edit-panel { display: flex; flex-direction: column; gap: 6px; padding: 10px; background: var(--color-bg-tertiary); border-radius: var(--radius-md); }
.input { padding: 6px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 12px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; }
.input:focus { border-color: var(--color-accent); }
.textarea { padding: 6px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 11px; font-family: 'SF Mono', Menlo, monospace; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; resize: vertical; }
.textarea:focus { border-color: var(--color-accent); }
.add-actions { display: flex; gap: 6px; }
.btn { display: flex; align-items: center; gap: 4px; padding: 4px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg-primary); color: var(--color-text-secondary); font-size: 11px; cursor: pointer; }
.btn:hover { background: var(--color-bg-tertiary); }
.btn.primary { border-color: var(--color-accent); color: var(--color-accent); }
.btn.primary:hover { background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary)); }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.scheme-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
.scheme-item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg-primary); transition: all 0.12s; }
.scheme-item.enabled { border-color: var(--color-success); background: color-mix(in srgb, var(--color-success) 4%, var(--color-bg-primary)); }
.toggle-btn { width: 28px; height: 28px; border: none; border-radius: var(--radius-sm); background: var(--color-bg-tertiary); color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.toggle-btn.on { background: var(--color-success); color: #fff; }
.toggle-btn:hover { opacity: 0.8; }
.scheme-info { flex: 1; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.scheme-name { font-size: 12px; font-weight: 500; color: var(--color-text-primary); }
.scheme-lines { font-size: 9px; color: var(--color-text-tertiary); }
.icon-btn { width: 22px; height: 22px; border: none; border-radius: 3px; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.icon-btn:hover { background: var(--color-bg-tertiary); color: var(--color-text-secondary); }
.icon-btn.del:hover { background: var(--color-error); color: #fff; }
.ok { color: var(--color-success); }
.empty { text-align: center; padding: 30px; font-size: 11px; color: var(--color-text-tertiary); }
</style>
