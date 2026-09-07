<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { SearchableCommand } from '@/utils/shortcutBinding';
import { invoke } from '@tauri-apps/api/core';
import { AlertTriangle, Keyboard, Plus, X } from 'lucide-vue-next';
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import ShortcutRecorder from '@/components/settings/ShortcutRecorder.vue';
import { formatShortcut } from '@/composables/useKeyboard';
import { getPluginShortcuts, setPluginShortcut } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import { filterCommandsByKeyword, resolveBestCommandMatch } from '@/utils/shortcutBinding';

const { t } = useI18n();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();

/** 快捷键相关状态 */
const shortcutError = ref<string | null>(null);

/** 全局快捷键列表 */
const globalShortcuts = computed(() => [
  {
    action: t('settings.shortcuts.toggleLauncher'),
    keys: formatShortcut(settingsStore.globalShortcut || 'Option+Space'),
    editable: true,
  },
  { action: t('settings.shortcuts.actionPanel'), keys: formatShortcut('meta+k'), editable: false },
  { action: t('settings.shortcuts.openSettings'), keys: formatShortcut('meta+,'), editable: false },
  { action: t('settings.shortcuts.closeOrBack'), keys: 'Esc', editable: false },
  { action: t('settings.shortcuts.detachPlugin'), keys: formatShortcut('meta+d'), editable: false },
]);

/** 快捷键绑定项 */
interface ShortcutBinding {
  id: number
  shortcut: string
  keyword: string
  pluginId: string
  commandName: string
  matchLabel: string
}
const shortcutBindings = ref<ShortcutBinding[]>([]);
let bindingIdCounter = 0;

/** 关键字搜索输入的当前匹配结果 */
const keywordSearchResults = ref<Record<number, SearchableCommand[]>>({});

/** 当前聚焦的关键字输入框所属 binding id（控制下拉显示） */
const focusedBindingId = ref<number | null>(null);

/** 网页快开动态条目（用于快捷键绑定） */
const webQuickCommands = ref<Array<SearchableCommand & { icon: string }>>([]);

/** 加载网页快开条目到可绑定列表 */
async function loadWebQuickCommands() {
  try {
    const list = await invoke<
      Array<{
        id: string
        name: string
        keyword: string
        kind: string
        enabled: boolean
      }>
    >('list_web_quick_features');
    webQuickCommands.value = (list || [])
      .filter(f => f.enabled)
      .map(f => ({
        pluginId: 'web-launcher',
        commandName: f.id,
        title: f.name,
        pluginName: t('webLauncher.title'),
        keywords: [f.keyword, f.name, f.kind === 'search' ? t('webLauncher.search') : t('webLauncher.directLink')],
        icon: 'external-link',
      }));
  }
  catch {
    webQuickCommands.value = [];
  }
}

/** 构建所有可搜索的命令列表 */
const allSearchableCommands = computed(() => {
  const list: Array<SearchableCommand & { icon: string }> = [];
  for (const plugin of pluginsStore.plugins) {
    // 仅启用且已安装的插件可绑定，避免注册后按键无效果
    if (!plugin.installed || !plugin.enabled)
      continue;
    for (const feature of plugin.features) {
      // 从 cmds 中提取关键词（字符串类型）
      const keywords = feature.cmds.filter((c): c is string => typeof c === 'string');
      list.push({
        pluginId: plugin.id,
        commandName: feature.code,
        title: keywords[0] || feature.code,
        pluginName: plugin.name,
        keywords,
        icon: feature.icon || plugin.icon || 'puzzle',
      });
    }
  }
  // 追加网页快开动态条目（可绑定快捷键直接搜索）
  list.push(...webQuickCommands.value);
  return list;
});

/** 搜索关键字匹配的命令（下拉展示用） */
function searchKeyword(keyword: string): SearchableCommand[] {
  return filterCommandsByKeyword(keyword, allSearchableCommands.value);
}

/**
 * 尝试用关键字命中命令并落库
 * @returns 是否已成功解析到命令
 */
async function tryResolveAndBind(binding: ShortcutBinding): Promise<boolean> {
  const best = resolveBestCommandMatch(binding.keyword, allSearchableCommands.value);
  if (!best)
    return false;
  await selectMatch(binding, best);
  return true;
}

/** 更新下拉列表内容（输入或聚焦时均调用） */
function updateDropdown(binding: ShortcutBinding) {
  const kw = binding.keyword.trim();
  // 空关键字 → 显示全部可用命令（限 30 条避免卡顿）
  const matches = kw ? searchKeyword(kw) : allSearchableCommands.value.slice(0, 30);
  keywordSearchResults.value[binding.id] = matches;
}

/** 聚焦关键字输入框 — 显示下拉供用户浏览/选择 */
function onKeywordFocus(binding: ShortcutBinding) {
  focusedBindingId.value = binding.id;
  updateDropdown(binding);
}

/** 失焦关键字输入框 — 延迟关闭下拉（等 click 事件先触发） */
function onKeywordBlur(binding: ShortcutBinding) {
  setTimeout(() => {
    if (focusedBindingId.value === binding.id) {
      focusedBindingId.value = null;
      keywordSearchResults.value[binding.id] = [];
    }
  }, 200);
}

/** 更新某个绑定的关键字并搜索；命中对应命令即自动绑定生效 */
function onKeywordInput(binding: ShortcutBinding) {
  updateDropdown(binding);
  // 唯一模糊命中，或唯一精确关键字/标题命中 → 直接生效；不清空已有绑定
  if (resolveBestCommandMatch(binding.keyword, allSearchableCommands.value)) {
    void tryResolveAndBind(binding);
  }
}

/** 选中匹配结果 — 同步显示名；如果快捷键已设置则立即保存到后端 */
async function selectMatch(binding: ShortcutBinding, match: SearchableCommand) {
  const oldPluginId = binding.pluginId;
  const oldCommandName = binding.commandName;

  binding.pluginId = match.pluginId;
  binding.commandName = match.commandName;
  // 关键字同步为命令标题，避免重载前后显示名跳变（如 "json" → "JSON 格式化"）
  binding.keyword = match.title;
  binding.matchLabel = `${match.pluginName} → ${match.title}`;
  // 关闭下拉
  keywordSearchResults.value[binding.id] = [];
  focusedBindingId.value = null;

  // 关键：如果快捷键已设置，立即保存到后端（解决先录快捷键后命中命令的场景）
  if (binding.shortcut) {
    const conflict = checkConflict(binding);
    if (conflict) {
      shortcutError.value = conflict;
      return;
    }
    try {
      // 切换命令时先清旧绑定
      if (oldPluginId && oldCommandName && (oldPluginId !== match.pluginId || oldCommandName !== match.commandName)) {
        await setPluginShortcut(oldPluginId, oldCommandName, '');
      }
      const canonical = await setPluginShortcut(binding.pluginId, binding.commandName, binding.shortcut);
      binding.shortcut = canonical || binding.shortcut;
      shortcutError.value = null;
    }
    catch (e) {
      shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
    }
  }
}

/** 冲突检测 — 检查快捷键是否与其他绑定、Launcher 或超级面板冲突 */
function checkConflict(binding: ShortcutBinding): string | null {
  if (!binding.shortcut)
    return null;
  const normalizedNew = binding.shortcut.toLowerCase();

  // 检查与 Launcher 冲突
  if ((settingsStore.globalShortcut || '').toLowerCase() === normalizedNew) {
    return t('settings.shortcuts.conflictLauncher');
  }

  // 检查与超级面板冲突
  if ((settingsStore.superPanelShortcut || '').toLowerCase() === normalizedNew) {
    return t('settings.shortcuts.conflictSuperPanel');
  }

  // 检查与其他绑定冲突
  for (const other of shortcutBindings.value) {
    if (other.id === binding.id)
      continue;
    if (other.shortcut && other.shortcut.toLowerCase() === normalizedNew) {
      return t('settings.shortcuts.conflictBinding', { name: other.keyword || other.matchLabel });
    }
  }
  return null;
}

/** 添加新快捷键绑定 */
function addBinding() {
  shortcutBindings.value.push({
    id: ++bindingIdCounter,
    shortcut: '',
    keyword: '',
    pluginId: '',
    commandName: '',
    matchLabel: '',
  });
}

/** 删除快捷键绑定 */
async function removeBinding(binding: ShortcutBinding) {
  // 先从后端清除
  if (binding.pluginId && binding.commandName && binding.shortcut) {
    try {
      await setPluginShortcut(binding.pluginId, binding.commandName, '');
    }
    catch (e) {
      console.error('清除快捷键失败:', e);
    }
  }
  shortcutBindings.value = shortcutBindings.value.filter(b => b.id !== binding.id);
  delete keywordSearchResults.value[binding.id];
}

/** 保存某个绑定的快捷键（允许先录制，关键字命中命令后再落库） */
async function saveBindingShortcut(binding: ShortcutBinding, shortcut: string) {
  const previous = binding.shortcut;
  binding.shortcut = shortcut;
  shortcutError.value = null;

  // 清除快捷键：有已绑定命令则同步清后端
  if (!shortcut) {
    if (binding.pluginId && binding.commandName) {
      try {
        await setPluginShortcut(binding.pluginId, binding.commandName, '');
      }
      catch (e) {
        binding.shortcut = previous;
        shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
      }
    }
    return;
  }

  // 尚未绑定命令：尝试用已填关键字命中；命中则 selectMatch 内落库
  if (!binding.pluginId || !binding.commandName) {
    const resolved = await tryResolveAndBind(binding);
    if (!resolved) {
      // 保留录制结果，待关键字命中命令后自动生效（不回滚、不报错）
      return;
    }
    return;
  }

  // 检查冲突（冲突时回滚 UI，保持与后端一致）
  const conflict = checkConflict(binding);
  if (conflict) {
    binding.shortcut = previous;
    shortcutError.value = conflict;
    return;
  }

  try {
    const canonical = await setPluginShortcut(binding.pluginId, binding.commandName, shortcut);
    binding.shortcut = canonical || shortcut;
  }
  catch (e) {
    binding.shortcut = previous;
    shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
  }
}
/** 加载自定义插件快捷键到绑定列表 */
async function loadPluginShortcuts() {
  try {
    // 确保网页快开条目已加载，便于解析绑定标签
    if (webQuickCommands.value.length === 0) {
      await loadWebQuickCommands();
    }
    const list = await getPluginShortcuts();
    const bindings: ShortcutBinding[] = [];
    for (const item of list) {
      if (!item.shortcut)
        continue;
      const plugin = pluginsStore.plugins.find(p => p.id === item.plugin_id);
      const feature = plugin?.features.find(f => f.code === item.command_name);
      const webCmd = webQuickCommands.value.find(
        c => c.pluginId === item.plugin_id && c.commandName === item.command_name,
      );
      // 标题：从 feature.cmds 中取第一个字符串，或用 feature.code
      const featureTitle = feature
        ? feature.cmds.find((c): c is string => typeof c === 'string') || feature.code
        : undefined;
      const title = featureTitle || webCmd?.title || item.command_name;
      const pluginName = plugin?.name || webCmd?.pluginName || item.plugin_id;
      bindings.push({
        id: ++bindingIdCounter,
        shortcut: item.shortcut,
        keyword: title,
        pluginId: item.plugin_id,
        commandName: item.command_name,
        matchLabel: `${pluginName} → ${title}`,
      });
    }
    shortcutBindings.value = bindings;
  }
  catch (e) {
    console.error('加载插件快捷键失败:', e);
  }
}

/** 获取插件图标组件 */
function getPluginIcon(iconName: string): Component {
  return getPluginIconComponent(iconName);
}

/** 更新全局唤起快捷键 */
async function handleSetLauncherShortcut(shortcut: string) {
  shortcutError.value = null;
  try {
    await settingsStore.updateGlobalShortcut(shortcut);
  }
  catch (e) {
    shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
  }
}

onMounted(async () => {
  await loadWebQuickCommands();
  await loadPluginShortcuts();
});
</script>

<template>
  <section class="settings-section">
    <div class="section-header compact-header">
      <Keyboard :size="18" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.shortcuts.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.shortcuts.desc') }}
        </p>
      </div>
    </div>

    <p v-if="shortcutError" class="shortcut-error">
      <AlertTriangle :size="14" style="vertical-align: middle; margin-right: 4px" />
      {{ shortcutError }}
    </p>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.shortcuts.system') }}
      </h3>
      <div class="hk-table">
        <div v-for="shortcut in globalShortcuts" :key="shortcut.action" class="hk-row">
          <span class="hk-name">{{ shortcut.action }}</span>
          <ShortcutRecorder
            v-if="shortcut.editable"
            compact
            :model-value="settingsStore.globalShortcut"
            @update:model-value="handleSetLauncherShortcut"
          />
          <kbd v-else class="hk-fixed">{{ shortcut.keys }}</kbd>
        </div>
      </div>
    </div>

    <div class="setting-group">
      <div class="group-title-row">
        <h3 class="group-title">
          {{ $t('settings.shortcuts.pluginBindings') }}
        </h3>
        <button class="add-binding-btn" :title="$t('settings.shortcuts.addBinding')" @click="addBinding">
          <Plus :size="13" /> {{ $t('settings.shortcuts.addBinding') }}
        </button>
      </div>
      <p class="group-desc">
        {{ $t('settings.shortcuts.bindingDesc') }}
      </p>

      <div v-if="shortcutBindings.length > 0" class="hk-table bindings-table">
        <div
          v-for="binding in shortcutBindings"
          :key="binding.id"
          class="hk-row binding"
          :class="{ 'dropdown-open': focusedBindingId === binding.id }"
        >
          <ShortcutRecorder
            compact
            :model-value="binding.shortcut"
            allow-clear
            :placeholder="$t('settings.shortcuts.record')"
            @update:model-value="(val: string) => saveBindingShortcut(binding, val)"
          />
          <div class="hk-keyword-wrap">
            <input
              v-model="binding.keyword"
              type="text"
              class="hk-keyword-input"
              :class="{ 'has-match': !!binding.pluginId }"
              :placeholder="binding.matchLabel || $t('settings.shortcuts.keywordPlaceholder')"
              @input="onKeywordInput(binding)"
              @focus="onKeywordFocus(binding)"
              @blur="onKeywordBlur(binding)"
            >
            <!-- 已绑定命令时显示标签 -->
            <span v-if="binding.matchLabel && !binding.keyword" class="binding-match-tag">{{
              binding.matchLabel
            }}</span>
            <!-- 有快捷键但未绑命令时显示提示（下拉展开时隐藏避免挤压） -->
            <span
              v-if="binding.shortcut && !binding.pluginId && focusedBindingId !== binding.id"
              class="binding-pending-hint"
            >
              <AlertTriangle :size="11" />
              {{ $t('settings.shortcuts.pendingCommand') }}
            </span>
            <!-- 下拉命令列表（聚焦或输入时显示） -->
            <div
              v-if="keywordSearchResults[binding.id]?.length && focusedBindingId === binding.id"
              class="keyword-dropdown"
            >
              <div
                v-for="match in keywordSearchResults[binding.id]"
                :key="`${match.pluginId}-${match.commandName}`"
                class="keyword-match"
                :class="{ active: binding.pluginId === match.pluginId && binding.commandName === match.commandName }"
                @mousedown.prevent="selectMatch(binding, match)"
              >
                <component
                  :is="
                    getPluginIcon(allSearchableCommands.find((c) => c.pluginId === match.pluginId)?.icon || 'puzzle')
                  "
                  :size="13"
                />
                <span class="match-plugin">{{ match.pluginName }}</span>
                <span class="match-arrow">→</span>
                <span class="match-title">{{ match.title }}</span>
              </div>
            </div>
          </div>
          <button class="binding-remove-btn" :title="$t('common.delete')" @click="removeBinding(binding)">
            <X :size="13" />
          </button>
        </div>
      </div>

      <p v-else class="empty-hint">
        {{ $t('settings.shortcuts.emptyHint') }}
      </p>

      <details v-if="allSearchableCommands.length > 0" class="command-reference">
        <summary class="reference-summary">
          {{ $t('settings.shortcuts.commandReference') }}
        </summary>
        <div class="reference-list">
          <div v-for="cmd in allSearchableCommands" :key="`${cmd.pluginId}-${cmd.commandName}`" class="reference-item">
            <component :is="getPluginIcon(cmd.icon)" :size="13" class="ref-icon" />
            <span class="ref-plugin">{{ cmd.pluginName }}</span>
            <span class="ref-arrow">→</span>
            <span class="ref-title">{{ cmd.title }}</span>
            <span v-if="cmd.keywords.length" class="ref-keywords">
              ({{ cmd.keywords.slice(0, 3).join(', ') }}<span v-if="cmd.keywords.length > 3"> …</span>)
            </span>
          </div>
        </div>
      </details>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
/* ─── 快捷键 ─── */
.shortcut-error {
  font-size: 12px;
  color: var(--color-error);
  margin-bottom: 12px;
  padding: 8px 12px;
  background: color-mix(in srgb, var(--color-error) 8%, var(--color-bg-primary));
  border-radius: var(--radius-md);
}

.hk-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  border-radius: 8px;
  overflow: hidden;
  background: var(--color-bg-secondary);
}
/* 绑定表需露出绝对定位下拉，不能裁切 */
.hk-table.bindings-table {
  overflow: visible;
}
.hk-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--color-border-light);
}
.hk-row:last-child {
  border-bottom: none;
}
.hk-row.binding {
  gap: 6px;
  position: relative;
  overflow: visible;
  z-index: 1;
}
/* 当前展开下拉的行抬高层级，避免被后续行盖住 */
.hk-row.binding.dropdown-open {
  z-index: 50;
}
.hk-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hk-fixed {
  min-width: 96px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
  background: var(--color-bg-tertiary);
  border-radius: 6px;
  border: 1px solid var(--color-border);
}
.hk-keyword-wrap {
  flex: 1;
  position: relative;
  min-width: 0;
  overflow: visible;
}
.hk-keyword-input {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.hk-keyword-input:focus {
  border-color: var(--color-accent);
}
.hk-keyword-input::placeholder {
  color: var(--color-text-tertiary);
}

.group-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.group-desc {
  font-size: 11px;
  color: var(--color-text-tertiary);
  margin: 2px 0 8px;
  line-height: 1.4;
}
.add-binding-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-bg-primary);
  color: var(--color-accent);
  font-size: 11px;
  cursor: pointer;
}
.add-binding-btn:hover {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}
.compact-header .section-desc {
  font-size: 11px;
}

.keyword-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  min-width: 220px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  z-index: 200;
  max-height: 240px;
  overflow-y: auto;
  overflow-x: hidden;
}
.keyword-match {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.1s;
  white-space: nowrap;
  line-height: 1.4;
  min-height: 32px;
  box-sizing: border-box;
}
.keyword-match:hover,
.keyword-match.active {
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}
.keyword-match.active {
  border-left: 2px solid var(--color-accent);
}
.match-plugin {
  color: var(--color-text-secondary);
}
.match-arrow {
  color: var(--color-text-tertiary);
  font-size: 11px;
}
.match-title {
  color: var(--color-text-primary);
  font-weight: 500;
}
.hk-keyword-input.has-match {
  border-color: color-mix(in srgb, var(--color-accent) 40%, var(--color-border));
}
.binding-match-tag {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 10px;
  color: var(--color-accent);
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 60%;
}
.binding-pending-hint {
  display: flex;
  align-items: center;
  gap: 3px;
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 10px;
  color: var(--color-warning, #e6a23c);
  pointer-events: none;
  white-space: nowrap;
}
.binding-match-label {
  display: block;
  font-size: 11px;
  color: var(--color-accent);
  margin-top: 4px;
}
.binding-remove-btn {
  flex: 0 0 28px;
  height: 28px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}
.binding-remove-btn:hover {
  color: var(--color-danger, #ef4444);
  background: color-mix(in srgb, var(--color-danger, #ef4444) 8%, transparent);
}

/* ─── 命令参考 ─── */
.command-reference {
  margin-top: 12px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
}
.reference-summary {
  padding: 8px 12px;
  font-size: 12px;
  color: var(--color-text-secondary);
  cursor: pointer;
  user-select: none;
}
.reference-summary:hover {
  color: var(--color-accent);
}
.reference-list {
  padding: 4px 12px 8px;
  max-height: 200px;
  overflow-y: auto;
}
.reference-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  font-size: 12px;
}
.ref-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.ref-plugin {
  color: var(--color-text-secondary);
}
.ref-arrow {
  color: var(--color-text-tertiary);
  font-size: 10px;
}
.ref-title {
  color: var(--color-text-primary);
  font-weight: 500;
}
.ref-keywords {
  color: var(--color-text-tertiary);
  font-size: 11px;
}

.empty-hint {
  font-size: 13px;
  color: var(--color-text-tertiary);
  padding: 12px 0;
}
</style>
