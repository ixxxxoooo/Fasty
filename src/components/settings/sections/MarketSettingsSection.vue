<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { PluginInfo } from '@/types';
import { ArrowLeft, CheckCircle2, Download, Search } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';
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
    logger.error('settings', '重新安装插件失败', e);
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
@import './MarketSettingsSection.css';
</style>
