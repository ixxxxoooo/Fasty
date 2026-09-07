<!-- @author ixxxxoooo -->
<!-- 网页快开 — 搜索引擎模板 + 直达链接；支持快捷键读剪贴板关键字搜索 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { ExternalLink, Link2, Plus, Save, Search, Trash2, X, Zap } from 'lucide-vue-next';
import { computed, inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();

/** 快开条目 */
interface WebQuickFeature {
  id: string
  name: string
  keyword: string
  url: string
  kind: 'search' | 'link'
  enabled: boolean
}

const route = useRoute();
const pluginData = inject<Ref<Record<string, any>>>('pluginData');
const features = ref<WebQuickFeature[]>([]);
const query = ref('');
const showAdd = ref(false);
const editingId = ref<string | null>(null);

const form = ref({
  name: '',
  keyword: '',
  url: '',
  kind: 'search' as 'search' | 'link',
});

function buildDefaultFeatures(): WebQuickFeature[] {
  return [
    {
      id: 'google',
      name: t('webLauncher.defaultGoogle'),
      keyword: 'gg',
      url: 'https://www.google.com/search?q=%s',
      kind: 'search',
      enabled: true,
    },
    {
      id: 'baidu',
      name: t('webLauncher.defaultBaidu'),
      keyword: 'bd',
      url: 'https://www.baidu.com/s?wd=%s',
      kind: 'search',
      enabled: true,
    },
    {
      id: 'bing',
      name: t('webLauncher.defaultBing'),
      keyword: 'bing',
      url: 'https://www.bing.com/search?q=%s',
      kind: 'search',
      enabled: true,
    },
    { id: 'github', name: 'GitHub', keyword: 'gh', url: 'https://github.com', kind: 'link', enabled: true },
    { id: 'chatgpt', name: 'ChatGPT', keyword: 'gpt', url: 'https://chatgpt.com', kind: 'link', enabled: true },
  ];
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q)
    return features.value;
  return features.value.filter(
    f => f.name.toLowerCase().includes(q) || f.keyword.toLowerCase().includes(q) || f.url.toLowerCase().includes(q),
  );
});

/** 持久化并同步搜索索引 */
async function persist() {
  if (pluginData?.value) {
    pluginData.value.features = features.value;
  }
  try {
    await invoke('sync_web_quick_features');
  }
  catch (e) {
    logger.error('web-launcher', '同步搜索索引失败', e);
  }
}

function loadData() {
  if (Array.isArray(pluginData?.value?.features) && pluginData.value.features.length > 0) {
    features.value = pluginData.value.features;
  }
  else if (Array.isArray(pluginData?.value?.bookmarks) && pluginData.value.bookmarks.length > 0) {
    // 兼容旧书签数据
    features.value = pluginData.value.bookmarks.map((b: any, i: number) => ({
      id: b.id || `legacy-${i}`,
      name: b.name || t('webLauncher.untitled'),
      keyword: (b.name || 'web').slice(0, 2).toLowerCase(),
      url: b.url || '',
      kind: (b.url || '').includes('%s') ? 'search' : 'link',
      enabled: true,
    }));
    void persist();
  }
  else {
    features.value = structuredClone(buildDefaultFeatures());
    void persist();
  }
}

/** 用可选关键字打开 */
async function runFeature(f: WebQuickFeature, text?: string) {
  try {
    await invoke('web_quick_run', {
      featureId: f.id,
      query: text?.trim() || null,
    });
  }
  catch (e) {
    logger.error('web-launcher', '打开失败', e);
    // 无关键字时对 search 类给出提示，对 link 直接用前端打开
    if (f.kind === 'link' || !f.url.includes('%s')) {
      try {
        await fasty.shellOpenUrl(f.url);
      }
      catch (e) {
        logger.warn('web-launcher', '备用打开链接失败', e);
      }
    }
    else {
      alert(String(e));
    }
  }
}

function resetForm() {
  form.value = { name: '', keyword: '', url: '', kind: 'search' };
  editingId.value = null;
  showAdd.value = false;
}

function startAdd() {
  resetForm();
  showAdd.value = true;
}

function startEdit(f: WebQuickFeature) {
  form.value = {
    name: f.name,
    keyword: f.keyword,
    url: f.url,
    kind: f.kind,
  };
  editingId.value = f.id;
  showAdd.value = true;
}

async function saveForm() {
  const name = form.value.name.trim();
  const keyword = form.value.keyword.trim().toLowerCase();
  let url = form.value.url.trim();
  if (!name || !keyword || !url)
    return;
  if (!url.startsWith('http'))
    url = `https://${url}`;
  if (form.value.kind === 'search' && !url.includes('%s')) {
    alert(t('webLauncher.searchUrlRequired'));
    return;
  }

  if (editingId.value) {
    const target = features.value.find(x => x.id === editingId.value);
    if (target) {
      target.name = name;
      target.keyword = keyword;
      target.url = url;
      target.kind = form.value.kind;
    }
  }
  else {
    features.value.push({
      id: `feat-${Date.now()}`,
      name,
      keyword,
      url,
      kind: form.value.kind,
      enabled: true,
    });
  }
  resetForm();
  await persist();
}

async function removeFeature(id: string) {
  features.value = features.value.filter(f => f.id !== id);
  await persist();
}

async function toggleEnabled(f: WebQuickFeature) {
  f.enabled = !f.enabled;
  await persist();
}

onMounted(async () => {
  loadData();
  await persist();

  const initialContent = route.query.initialContent;
  if (typeof initialContent === 'string' && initialContent.startsWith('http')) {
    try {
      await fasty.shellOpenUrl(initialContent);
    }
    catch (e) {
      logger.warn('web-launcher', '打开初始链接失败', e);
    }
  }

  // 从启动器带 command 进入时，若是条目 id 则直接执行
  const cmd = route.query.command;
  if (typeof cmd === 'string' && cmd && cmd !== 'open') {
    const f = features.value.find(x => x.id === cmd);
    if (f) {
      const payload = typeof route.query.q === 'string' ? route.query.q : undefined;
      await runFeature(f, payload);
    }
  }
});
</script>

<template>
  <div class="web-quick">
    <div class="tip">
      <Zap :size="12" />
      <span>
        {{ $t('webLauncher.usageTip') }}
      </span>
    </div>

    <div class="toolbar">
      <div class="search-wrap">
        <Search :size="13" />
        <input v-model="query" class="search-input" :placeholder="$t('webLauncher.filterPlaceholder')">
      </div>
      <button class="btn-accent" @click="startAdd">
        <Plus :size="13" /> {{ $t('webLauncher.addNew') }}
      </button>
    </div>

    <div v-if="showAdd" class="editor">
      <div class="kind-tabs">
        <button class="tab" :class="[{ active: form.kind === 'search' }]" @click="form.kind = 'search'">
          <Search :size="12" /> {{ $t('webLauncher.searchEngine') }}
        </button>
        <button class="tab" :class="[{ active: form.kind === 'link' }]" @click="form.kind = 'link'">
          <Link2 :size="12" /> {{ $t('webLauncher.directLink') }}
        </button>
      </div>
      <div class="form-grid">
        <input v-model="form.name" class="field" :placeholder="$t('webLauncher.namePlaceholder')">
        <input v-model="form.keyword" class="field" :placeholder="$t('webLauncher.keywordPlaceholder')">
        <input
          v-model="form.url"
          class="field full"
          :placeholder="
            form.kind === 'search' ? $t('webLauncher.urlSearchPlaceholder') : $t('webLauncher.urlLinkPlaceholder')
          "
        >
      </div>
      <div class="form-actions">
        <button class="btn-accent" @click="saveForm">
          <Save :size="12" /> {{ $t('webLauncher.save') }}
        </button>
        <button class="btn-ghost" @click="resetForm">
          <X :size="12" /> {{ $t('common.cancel') }}
        </button>
      </div>
    </div>

    <div class="list">
      <div v-for="f in filtered" :key="f.id" class="row" :class="[{ off: !f.enabled }]">
        <button
          class="toggle"
          :class="{ on: f.enabled }"
          :title="f.enabled ? $t('webLauncher.disabled') : $t('webLauncher.enabled')"
          @click="toggleEnabled(f)"
        >
          <span class="dot" />
        </button>
        <div class="meta" @click="runFeature(f)">
          <div class="title-row">
            <span class="name">{{ f.name }}</span>
            <kbd class="kw">{{ f.keyword }}</kbd>
            <span class="badge">{{
              f.kind === 'search' ? $t('webLauncher.search') : $t('webLauncher.directLink')
            }}</span>
          </div>
          <span class="url">{{ f.url }}</span>
        </div>
        <button class="icon-btn" :title="$t('webLauncher.tryRun')" @click="runFeature(f)">
          <ExternalLink :size="12" />
        </button>
        <button class="icon-btn" :title="$t('webLauncher.edit')" @click="startEdit(f)">
          ✎
        </button>
        <button class="icon-btn del" :title="$t('webLauncher.delete')" @click="removeFeature(f.id)">
          <Trash2 :size="12" />
        </button>
      </div>
      <div v-if="!filtered.length" class="empty">
        {{ $t('webLauncher.noItems') }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.web-quick {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 8px;
  padding: 10px 12px;
  overflow: hidden;
}
.tip {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-secondary));
  color: var(--color-text-secondary);
  font-size: 11px;
  line-height: 1.45;
  flex-shrink: 0;
}
.tip code {
  font-family: var(--font-mono);
  color: var(--color-accent);
}
.toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-shrink: 0;
}
.search-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  height: 32px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-tertiary);
}
.search-wrap:focus-within {
  border-color: var(--color-accent);
}
.search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 12px;
  color: var(--color-text-primary);
}
.btn-accent {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: #fff;
  font-size: 12px;
  cursor: pointer;
}
.btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
}
.editor {
  padding: 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}
.kind-tabs {
  display: flex;
  gap: 4px;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 11px;
  cursor: pointer;
}
.tab.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.field {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
}
.field.full {
  grid-column: 1 / -1;
}
.field:focus {
  border-color: var(--color-accent);
}
.form-actions {
  display: flex;
  gap: 6px;
}
.list {
  flex: 1;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  transition: background 0.12s;
}
.row:hover {
  background: var(--color-bg-tertiary);
}
.row.off {
  opacity: 0.45;
}
.toggle {
  width: 28px;
  height: 16px;
  border-radius: 999px;
  border: none;
  background: var(--color-border);
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
}
.toggle.on {
  background: var(--color-accent);
}
.toggle .dot {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  transition: left 0.15s;
}
.toggle.on .dot {
  left: 14px;
}
.meta {
  flex: 1;
  min-width: 0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
}
.kw {
  font-family: var(--font-mono);
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
}
.badge {
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.url {
  font-size: 10px;
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.icon-btn {
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.icon-btn:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}
.icon-btn.del:hover {
  background: var(--color-error);
  color: #fff;
}
.empty {
  text-align: center;
  padding: 32px;
  color: var(--color-text-tertiary);
  font-size: 12px;
}
</style>
