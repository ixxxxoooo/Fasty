<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { PluginInfo } from '@/types';
import { ArrowLeft, CheckCircle2, Download, Search } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePluginsStore } from '@/stores/plugins';
import { getPluginIconComponent } from '@/utils/pluginIcons';

const { t } = useI18n();
const pluginsStore = usePluginsStore();

/** 插件详情页状态 */
const detailPlugin = ref<PluginInfo | null>(null);

/** 打开插件详情 */
function openPluginDetail(plugin: PluginInfo) {
  detailPlugin.value = plugin;
}

/** 关闭插件详情 */
function closePluginDetail() {
  detailPlugin.value = null;
}

/** 提取 feature.cmds 中的字符串关键词（预计算，避免模板内 .filter()）（AGENTS.md 第 8 节） */
function getStringCmds(cmds: (string | Record<string, unknown>)[]): string[] {
  return cmds.filter((c): c is string => typeof c === 'string');
}
/** 插件市场搜索词 */
const marketSearch = ref('');

/** 插件分类 */
const marketCategory = ref<string>('all');
const pluginCategories = computed(() => [
  { key: 'all', label: t('settings.market.categories.all') },
  { key: 'development', label: t('settings.market.categories.development') },
  { key: 'utility', label: t('settings.market.categories.utility') },
  { key: 'system', label: t('settings.market.categories.system') },
  { key: 'network', label: t('settings.market.categories.network') },
]);

/** 获取插件的分类 */
function getPluginCategory(plugin: PluginInfo): string {
  return plugin.category || 'utility';
}

/** 市场展示的插件（支持搜索和分类过滤） */
const marketPlugins = computed(() => {
  let list = pluginsStore.plugins;
  // 分类过滤
  if (marketCategory.value !== 'all') {
    list = list.filter(p => getPluginCategory(p) === marketCategory.value);
  }
  // 搜索过滤
  const q = marketSearch.value.toLowerCase().trim();
  if (q) {
    list = list.filter(
      p =>
        p.name.toLowerCase().includes(q)
        || p.description.toLowerCase().includes(q)
        || p.id.toLowerCase().includes(q)
        || p.features.some(f => f.cmds.some(c => typeof c === 'string' && c.toLowerCase().includes(q))),
    );
  }
  return list;
});
/** 获取插件图标组件 */
function getPluginIcon(iconName: string): Component {
  return getPluginIconComponent(iconName);
}
/** 重新安装插件 */
async function handleReinstall(id: string) {
  try {
    await pluginsStore.installPlugin(id);
  }
  catch (e) {
    console.error('重新安装插件失败:', e);
  }
}
</script>

<template>
  <section class="settings-section">
    <!-- 插件详情页 -->
    <template v-if="detailPlugin">
      <div class="section-header">
        <button class="detail-back-btn" @click="closePluginDetail">
          <ArrowLeft :size="16" />
        </button>
        <div>
          <h2 class="section-title">
            {{ detailPlugin.name }}
          </h2>
          <p class="section-desc">
            {{ $t('settings.market.detail') }}
          </p>
        </div>
      </div>

      <div class="detail-body">
        <div class="detail-hero">
          <div class="detail-icon-wrap">
            <component :is="getPluginIcon(detailPlugin.icon || 'puzzle')" :size="36" />
          </div>
          <div class="detail-info">
            <h3 class="detail-name">
              {{ detailPlugin.name }}
            </h3>
            <p class="detail-version">
              v{{ detailPlugin.version }} · {{ detailPlugin.author }}
            </p>
            <div class="detail-tags">
              <span v-if="detailPlugin.builtin" class="market-tag builtin">{{ $t('settings.plugins.builtin') }}</span>
              <span v-else class="market-tag third-party">{{ $t('settings.plugins.thirdParty') }}</span>
              <span v-if="detailPlugin.installed && detailPlugin.enabled" class="market-tag installed">{{
                $t('common.installed')
              }}</span>
              <span v-else-if="!detailPlugin.installed" class="market-tag">{{
                $t('settings.market.notInstalled')
              }}</span>
            </div>
          </div>
          <div class="detail-action">
            <button v-if="detailPlugin.installed && detailPlugin.enabled" class="market-installed-btn" disabled>
              <CheckCircle2 :size="14" /> {{ $t('common.installed') }}
            </button>
            <button v-else class="market-install-btn" @click="handleReinstall(detailPlugin.id)">
              <Download :size="14" /> {{ $t('common.install') }}
            </button>
          </div>
        </div>

        <p class="detail-desc">
          {{ detailPlugin.description }}
        </p>

        <!-- 命令列表 -->
        <div class="detail-section">
          <h4 class="detail-section-title">
            {{ $t('settings.market.commands') }}
          </h4>
          <p class="detail-section-hint">
            {{ $t('settings.market.commandsHint') }}
          </p>
          <div class="detail-commands">
            <div v-for="feature in detailPlugin.features" :key="feature.code" class="detail-cmd-item">
              <div class="cmd-header">
                <span class="cmd-title">{{ getStringCmds(feature.cmds)[0] || feature.code }}</span>
                <span v-if="feature.explain" class="cmd-subtitle">{{ feature.explain }}</span>
              </div>
              <div v-if="getStringCmds(feature.cmds).length" class="cmd-keywords">
                <span class="keyword-label">{{ $t('webLauncher.keyword') }}：</span>
                <span v-for="kw in getStringCmds(feature.cmds)" :key="String(kw)" class="keyword-tag">{{ kw }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 权限 -->
        <div v-if="detailPlugin.permissions?.length" class="detail-section">
          <h4 class="detail-section-title">
            {{ $t('settings.market.requiredPermissions') }}
          </h4>
          <div class="detail-perms">
            <span v-for="perm in detailPlugin.permissions" :key="perm" class="perm-tag">{{ perm }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- 插件列表（市场首页） -->
    <template v-else>
      <div class="section-header">
        <Download :size="20" class="section-header-icon" />
        <div>
          <h2 class="section-title">
            {{ $t('settings.market.title') }}
          </h2>
          <p class="section-desc">
            {{ $t('settings.market.desc') }}
          </p>
        </div>
      </div>

      <!-- 搜索 + 分类 -->
      <div class="market-toolbar">
        <div class="market-search-wrap">
          <Search :size="14" class="market-search-icon" />
          <input
            v-model="marketSearch"
            type="text"
            class="market-search-input"
            :placeholder="$t('settings.market.searchPlaceholder')"
          >
        </div>
      </div>

      <div class="market-categories">
        <button
          v-for="cat in pluginCategories"
          :key="cat.key"
          class="market-cat-btn"
          :class="[{ active: marketCategory === cat.key }]"
          @click="marketCategory = cat.key"
        >
          {{ cat.label }}
        </button>
      </div>

      <!-- 插件卡片网格 -->
      <div v-if="marketPlugins.length === 0" class="empty-hint">
        {{ marketSearch ? $t('settings.market.noMatch') : $t('settings.market.noCategory') }}
      </div>

      <div v-else class="market-grid">
        <div v-for="plugin in marketPlugins" :key="plugin.id" class="market-card" @click="openPluginDetail(plugin)">
          <div class="market-card-header">
            <div class="market-card-icon">
              <component :is="getPluginIcon(plugin.icon || 'puzzle')" :size="22" />
            </div>
            <div class="market-card-meta">
              <span class="market-card-name">{{ plugin.name }}</span>
              <span class="market-card-version">v{{ plugin.version }} · {{ plugin.author }}</span>
            </div>
          </div>
          <p class="market-card-desc">
            {{ plugin.description }}
          </p>
          <div class="market-card-footer">
            <div class="market-card-tags">
              <span v-if="plugin.builtin" class="market-tag builtin">{{ $t('settings.plugins.builtin') }}</span>
              <span v-else class="market-tag third-party">{{ $t('settings.plugins.thirdParty') }}</span>
            </div>
            <button v-if="plugin.installed && plugin.enabled" class="market-installed-btn" disabled @click.stop>
              <CheckCircle2 :size="13" /> {{ $t('common.installed') }}
            </button>
            <button v-else class="market-install-btn" @click.stop="handleReinstall(plugin.id)">
              <Download :size="13" /> {{ $t('common.install') }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
/* ─── 插件市场 ─── */
.market-toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.market-search-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.market-search-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.market-search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--color-text-primary);
}
.market-categories {
  display: flex;
  gap: 4px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.market-cat-btn {
  padding: 5px 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 12px;
  border-radius: 16px;
  cursor: pointer;
  transition: all 0.1s;
}
.market-cat-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.market-cat-btn.active {
  background: var(--color-accent);
  color: #fff;
  border-color: var(--color-accent);
}

.market-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.market-card {
  display: flex;
  flex-direction: column;
  padding: 14px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-lg);
  background: var(--color-bg-primary);
  transition: all 0.15s;
  cursor: pointer;
}
.market-card:hover {
  border-color: var(--color-accent);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--color-accent) 8%, transparent);
}
.market-card-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.market-card-icon {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-accent);
  flex-shrink: 0;
}
.market-card-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.market-card-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.market-card-version {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.market-card-desc {
  flex: 1;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-secondary);
  margin-bottom: 10px;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.market-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.market-card-tags {
  display: flex;
  gap: 4px;
}
.market-tag {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 8px;
}
.market-tag.builtin {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-accent);
}
.market-tag.third-party {
  background: color-mix(in srgb, var(--color-warning) 10%, transparent);
  color: var(--color-warning);
}
.market-install-btn,
.market-enable-btn,
.market-installed-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border: none;
  border-radius: var(--radius-md);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.1s;
}
.market-install-btn {
  background: var(--color-accent);
  color: #fff;
}
.market-install-btn:hover {
  opacity: 0.9;
}
.market-enable-btn {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-accent);
}
.market-enable-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
}
.market-installed-btn {
  background: var(--color-bg-tertiary);
  color: var(--color-success);
  cursor: default;
}
.market-tag.installed {
  background: color-mix(in srgb, var(--color-success) 10%, transparent);
  color: var(--color-success);
}

/* ─── 插件详情页 ─── */
.detail-back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.15s;
  flex-shrink: 0;
}
.detail-back-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.detail-body {
  padding: 4px 0;
}

.detail-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: var(--radius-lg);
  background: var(--color-bg-secondary);
  margin-bottom: 16px;
}
.detail-icon-wrap {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-accent);
  flex-shrink: 0;
}
.detail-info {
  flex: 1;
  min-width: 0;
}
.detail-name {
  font-size: 18px;
  font-weight: 700;
  color: var(--color-text-primary);
  margin: 0;
}
.detail-version {
  font-size: 12px;
  color: var(--color-text-tertiary);
  margin: 2px 0 6px;
}
.detail-tags {
  display: flex;
  gap: 4px;
}
.detail-action {
  flex-shrink: 0;
}

.detail-desc {
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-secondary);
  margin-bottom: 20px;
}

.detail-section {
  margin-bottom: 18px;
}
.detail-section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0 0 4px;
}
.detail-section-hint {
  font-size: 11px;
  color: var(--color-text-tertiary);
  margin: 0 0 10px;
}

.detail-commands {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.detail-cmd-item {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
}
.cmd-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.cmd-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}
.cmd-subtitle {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.cmd-keywords {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.keyword-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.keyword-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  color: var(--color-accent);
}
.detail-perms {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.perm-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}
</style>
