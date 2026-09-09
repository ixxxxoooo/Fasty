// @author ixxxxoooo
// 快捷键设置 — 全局快捷键、插件绑定、命令搜索与冲突检测

import type { Component } from 'vue';
import type { SearchableCommand } from '@/utils/shortcutBinding';
import { invoke } from '@tauri-apps/api/core';
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatShortcut } from '@/composables/useKeyboard';
import { getPluginShortcuts, setPluginShortcut } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import { filterCommandsByKeyword, resolveBestCommandMatch } from '@/utils/shortcutBinding';

/** 快捷键绑定项 */
export interface ShortcutBinding {
  id: number
  shortcut: string
  keyword: string
  pluginId: string
  commandName: string
  matchLabel: string
}

export function useShortcutsSettings() {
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

  const shortcutBindings = ref<ShortcutBinding[]>([]);
  let bindingIdCounter = 0;

  /** 关键字搜索输入的当前匹配结果 */
  const keywordSearchResults = ref<Record<number, SearchableCommand[]>>({});

  /** 当前聚焦的关键字输入框所属 binding id（控制下拉显示） */
  const focusedBindingId = ref<number | null>(null);

  /** 网页快开动态条目（用于快捷键绑定） */
  const webQuickCommands = ref<Array<SearchableCommand & { icon: string }>>([]);

  /** 加载网页快开条目到可绑定列表 */
  async function loadWebQuickCommands(): Promise<void> {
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
    catch (e: unknown) {
      logger.debug('settings', '加载网页快开命令失败', e);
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
  function updateDropdown(binding: ShortcutBinding): void {
    const kw = binding.keyword.trim();
    // 空关键字 → 显示全部可用命令（限 30 条避免卡顿）
    const matches = kw ? searchKeyword(kw) : allSearchableCommands.value.slice(0, 30);
    keywordSearchResults.value[binding.id] = matches;
  }

  /** 聚焦关键字输入框 — 显示下拉供用户浏览/选择 */
  function onKeywordFocus(binding: ShortcutBinding): void {
    focusedBindingId.value = binding.id;
    updateDropdown(binding);
  }

  /** 失焦关键字输入框 — 延迟关闭下拉（等 click 事件先触发） */
  function onKeywordBlur(binding: ShortcutBinding): void {
    setTimeout(() => {
      if (focusedBindingId.value === binding.id) {
        focusedBindingId.value = null;
        keywordSearchResults.value[binding.id] = [];
      }
    }, 200);
  }

  /** 更新某个绑定的关键字并搜索；命中对应命令即自动绑定生效 */
  function onKeywordInput(binding: ShortcutBinding): void {
    updateDropdown(binding);
    // 唯一模糊命中，或唯一精确关键字/标题命中 → 直接生效；不清空已有绑定
    if (resolveBestCommandMatch(binding.keyword, allSearchableCommands.value)) {
      void tryResolveAndBind(binding);
    }
  }

  /** 选中匹配结果 — 同步显示名；如果快捷键已设置则立即保存到后端 */
  async function selectMatch(binding: ShortcutBinding, match: SearchableCommand): Promise<void> {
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
      catch (e: unknown) {
        logger.warn('settings', '保存插件快捷键绑定失败', e);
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
  function addBinding(): void {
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
  async function removeBinding(binding: ShortcutBinding): Promise<void> {
    // 先从后端清除
    if (binding.pluginId && binding.commandName && binding.shortcut) {
      try {
        await setPluginShortcut(binding.pluginId, binding.commandName, '');
      }
      catch (e) {
        logger.error('settings', '清除快捷键失败', e);
      }
    }
    shortcutBindings.value = shortcutBindings.value.filter(b => b.id !== binding.id);
    delete keywordSearchResults.value[binding.id];
  }

  /** 保存某个绑定的快捷键（允许先录制，关键字命中命令后再落库） */
  async function saveBindingShortcut(binding: ShortcutBinding, shortcut: string): Promise<void> {
    const previous = binding.shortcut;
    binding.shortcut = shortcut;
    shortcutError.value = null;

    // 清除快捷键：有已绑定命令则同步清后端
    if (!shortcut) {
      if (binding.pluginId && binding.commandName) {
        try {
          await setPluginShortcut(binding.pluginId, binding.commandName, '');
        }
        catch (e: unknown) {
          logger.warn('settings', '清除插件快捷键失败', e);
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
    catch (e: unknown) {
      logger.warn('settings', '设置插件快捷键失败', e);
      binding.shortcut = previous;
      shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
    }
  }

  /** 加载自定义插件快捷键到绑定列表 */
  async function loadPluginShortcuts(): Promise<void> {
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
      logger.error('settings', '加载插件快捷键失败', e);
    }
  }

  /** 获取插件图标组件 */
  function getPluginIcon(iconName: string): Component {
    return getPluginIconComponent(iconName);
  }

  /** 更新全局唤起快捷键 */
  async function handleSetLauncherShortcut(shortcut: string): Promise<void> {
    shortcutError.value = null;
    try {
      await settingsStore.updateGlobalShortcut(shortcut);
    }
    catch (e: unknown) {
      logger.warn('settings', '设置全局唤起快捷键失败', e);
      shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
    }
  }

  onMounted(async () => {
    await loadWebQuickCommands();
    await loadPluginShortcuts();
  });

  return {
    settingsStore,
    shortcutError,
    globalShortcuts,
    shortcutBindings,
    keywordSearchResults,
    focusedBindingId,
    allSearchableCommands,
    addBinding,
    removeBinding,
    saveBindingShortcut,
    onKeywordInput,
    onKeywordFocus,
    onKeywordBlur,
    selectMatch,
    getPluginIcon,
    handleSetLauncherShortcut,
  };
}
