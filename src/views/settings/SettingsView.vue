<!-- @author ixxxxoooo -->
<!-- 设置页面 — 分类丰富、样式规范 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter, useRoute } from 'vue-router';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  ArrowLeft,
  Settings,
  Palette,
  Keyboard,
  Puzzle,
  Download,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Info,
  MonitorSmartphone,
  Search,
  Eye,
  EyeOff,
  Trash2,
  Power,
  CheckCircle2,
  Globe,
  Plus,
  X,
  AlertTriangle,
  Bot,
  Key,
  Link,
  Cpu,
  Thermometer,
  Hash,
  Mouse,
  Shield,
  Timer,
  Sparkles,
  Sliders,
  Layers,
  RotateCcw,
  Check,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Pin,
  PinOff,
  Brain,
  RefreshCw,
  Edit3,
} from 'lucide-vue-next';
import { fasty } from '@/services/fasty-api';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import {
  filterCommandsByKeyword,
  resolveBestCommandMatch,
  type SearchableCommand,
} from '@/utils/shortcutBinding';
import { useSettingsStore, type ThemeMode, type CustomAiProvider } from '@/stores/settings';
import { usePluginsStore } from '@/stores/plugins';
import {
  pickPluginDirectory, getPluginShortcuts, setPluginShortcut,
  requestAccessibilityPermission,
  getAccessibilityStatus, openAccessibilitySettings,
  getSuperPanelMouseEnabled, setSuperPanelMouseEnabled,
  getSuperPanelMouseThreshold, setSuperPanelMouseThreshold,
  getSuperPanelMiddleClickEnabled, setSuperPanelMiddleClickEnabled,
  hideWindow,
  type AccessibilityStatus,
} from '@/services/tauri';
import { useKeyboard, formatShortcut } from '@/composables/useKeyboard';
import ShortcutRecorder from '@/components/settings/ShortcutRecorder.vue';
import AppSelect, { type AppSelectOption } from '@/components/common/AppSelect.vue';
import type { PluginInfo } from '@/types';
import type { UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { Effect, EffectState } from '@tauri-apps/api/window';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();

/** 界面语言下拉选项 */
const languageOptions: AppSelectOption[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' },
];

interface OfficialAiProvider {
  id: string;
  name: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: Array<{ value: string; label: string }>;
  needsKey: boolean;
}

const OFFICIAL_PROVIDERS: Record<string, OfficialAiProvider> = {
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek (深度求索)',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-v4-pro',
    models: [
      { value: 'deepseek-v4-pro', label: 'DeepSeek-V4 Pro (最新旗舰推理)' },
      { value: 'deepseek-v4-flash', label: 'DeepSeek-V4 Flash (最新极速轻量)' },
      { value: 'deepseek-chat', label: 'DeepSeek-V3 (通用对话)' },
      { value: 'deepseek-reasoner', label: 'DeepSeek-R1 (深度思考)' },
    ],
    needsKey: true,
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5-omni',
    models: [
      { value: 'gpt-5-omni', label: 'GPT-5 Omni (最新全模态旗舰)' },
      { value: 'o3-mini', label: 'o3-mini (高效推理思考)' },
      { value: 'gpt-4.5', label: 'GPT-4.5 (高阶知识与编码)' },
      { value: 'gpt-4o', label: 'GPT-4o (经典全能)' },
    ],
    needsKey: true,
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-7-sonnet-latest',
    models: [
      { value: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet (最新混合思考)' },
      { value: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet (高智表现)' },
      { value: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku (极速响应)' },
      { value: 'claude-3-opus-latest', label: 'Claude 3 Opus (专业长文)' },
    ],
    needsKey: true,
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (本地运行)',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'deepseek-v4-flash',
    models: [
      { value: 'deepseek-v4-flash', label: 'DeepSeek-V4 Flash (本地极速推理)' },
      { value: 'llama3.3:latest', label: 'Llama 3.3' },
      { value: 'qwen2.5:latest', label: 'Qwen 2.5' },
      { value: 'mistral-small:latest', label: 'Mistral Small' },
    ],
    needsKey: false,
  },
};

/** AI 供应商下拉选项（合并官方与用户自定义服务商） */
const aiProviderOptions = computed<AppSelectOption[]>(() => {
  const list: AppSelectOption[] = [
    { value: 'deepseek', label: t('settings.ai.providers.deepseek') },
    { value: 'openai', label: t('settings.ai.providers.openai') },
    { value: 'anthropic', label: t('settings.ai.providers.anthropic') },
    { value: 'ollama', label: t('settings.ai.providers.ollama') },
  ];

  if (settingsStore.aiCustomProviders.length > 0) {
    for (const cp of settingsStore.aiCustomProviders) {
      list.push({
        value: cp.id,
        label: `${cp.name} (${t('settings.ai.customProviders')})`,
      });
    }
  }

  return list;
});

const isOfficialProvider = computed(() => {
  return settingsStore.aiProvider in OFFICIAL_PROVIDERS;
});

const currentOfficialProvider = computed(() => {
  return OFFICIAL_PROVIDERS[settingsStore.aiProvider] ?? null;
});

const currentCustomProvider = computed(() => {
  return settingsStore.aiCustomProviders.find((p) => p.id === settingsStore.aiProvider) ?? null;
});

/** 切换服务商时自动适配模型与端点 */
async function handleAiProviderChange(newProvider: string) {
  await settingsStore.updateSetting('ai_provider', newProvider);

  fetchedModels.value = [];
  fetchModelMsg.value = '';

  if (newProvider in OFFICIAL_PROVIDERS) {
    const official = OFFICIAL_PROVIDERS[newProvider];
    await settingsStore.updateSetting('ai_base_url', '');
    await settingsStore.updateSetting('ai_model', official.defaultModel);
  } else {
    const custom = settingsStore.aiCustomProviders.find((p) => p.id === newProvider);
    if (custom) {
      await settingsStore.updateSetting('ai_base_url', custom.baseUrl);
      if (custom.defaultModel) {
        await settingsStore.updateSetting('ai_model', custom.defaultModel);
      } else if (custom.models && custom.models.length > 0) {
        await settingsStore.updateSetting('ai_model', custom.models[0]);
      }
      if (custom.apiKey) {
        await settingsStore.updateSetting('ai_api_key', custom.apiKey);
      }
    }
  }
}

/** 动态拉取模型状态 */
const isFetchingModels = ref(false);
const fetchModelMsg = ref('');
const fetchedModels = ref<Array<{ id: string; name: string }>>([]);

async function handleFetchModels() {
  if (isFetchingModels.value) return;
  isFetchingModels.value = true;
  fetchModelMsg.value = '';
  try {
    const list = await fasty.ai.getModels();
    if (Array.isArray(list) && list.length > 0) {
      fetchedModels.value = list.map((m: any) => ({
        id: m.id || m.name,
        name: m.name || m.id,
      }));
      fetchModelMsg.value = t('settings.ai.fetchModelsSuccess', { count: list.length });
    } else {
      fetchModelMsg.value = t('settings.ai.fetchModelsFailed');
    }
  } catch (e) {
    fetchModelMsg.value = t('settings.ai.fetchModelsFailed');
  } finally {
    isFetchingModels.value = false;
  }
}

/** API Key 明文切换显示状态 */
const showApiKey = ref(false);

/** 推荐模型快捷标签（当前服务商前 4 个最新代表模型或拉取到的前 6 个模型） */
const recommendedModelTags = computed<Array<{ value: string; label: string }>>(() => {
  if (fetchedModels.value.length > 0) {
    return fetchedModels.value.slice(0, 6).map((m) => ({ value: m.id, label: m.name }));
  }
  if (currentOfficialProvider.value) {
    return currentOfficialProvider.value.models;
  }
  if (currentCustomProvider.value?.models && currentCustomProvider.value.models.length > 0) {
    return currentCustomProvider.value.models.map((m) => ({ value: m, label: m }));
  }
  return [];
});

/** 自定义服务商管理弹窗 */
const showCustomModal = ref(false);
const editingProvider = ref<CustomAiProvider | null>(null);
const providerForm = ref({
  name: '',
  baseUrl: '',
  apiKey: '',
  defaultModel: '',
  modelsText: '',
});

function openCustomModal(provider?: CustomAiProvider) {
  if (provider) {
    editingProvider.value = provider;
    providerForm.value = {
      name: provider.name,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey || '',
      defaultModel: provider.defaultModel || '',
      modelsText: (provider.models || []).join(', '),
    };
  } else {
    editingProvider.value = null;
    providerForm.value = {
      name: '',
      baseUrl: '',
      apiKey: '',
      defaultModel: '',
      modelsText: '',
    };
  }
  showCustomModal.value = true;
}

async function saveCustomProviderForm() {
  if (!providerForm.value.name.trim() || !providerForm.value.baseUrl.trim()) return;

  const models = providerForm.value.modelsText
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const id = editingProvider.value ? editingProvider.value.id : `custom_${Date.now()}`;
  const defaultModel = providerForm.value.defaultModel.trim() || (models.length > 0 ? models[0] : '');

  const provider: CustomAiProvider = {
    id,
    name: providerForm.value.name.trim(),
    baseUrl: providerForm.value.baseUrl.trim(),
    apiKey: providerForm.value.apiKey.trim() || undefined,
    defaultModel,
    models,
  };

  await settingsStore.saveCustomProvider(provider);
  if (!editingProvider.value || settingsStore.aiProvider === id) {
    await handleAiProviderChange(id);
  }
  showCustomModal.value = false;
}

async function handleDeleteCustomProvider(id: string) {
  if (confirm(t('settings.ai.deleteConfirm'))) {
    await settingsStore.deleteCustomProvider(id);
  }
}

/** 当前选中的设置分类（支持通过 ?tab=super-panel 直达） */
const activeSection = ref(
  typeof route.query.tab === 'string' && route.query.tab ? route.query.tab : 'general'
);

watch(
  () => route.query.tab,
  (newTab) => {
    if (newTab && typeof newTab === 'string') {
      activeSection.value = newTab;
    }
  }
);

/** 展开的插件 ID */
const expandedPluginId = ref<string | null>(null);

/** 安装插件状态 */
const isInstalling = ref(false);
const installMessage = ref<string | null>(null);
const isDragOver = ref(false);

/** 快捷键相关状态 */
const shortcutError = ref<string | null>(null);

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

let unlistenDragDrop: UnlistenFn | null = null;

/** 设置分类列表 — 更丰富的分组 */
const sections = computed(() => [
  { id: 'general', label: t('settings.sections.general'), icon: Settings },
  { id: 'super-panel', label: t('settings.sections.superPanel'), icon: Sparkles },
  { id: 'appearance', label: t('settings.sections.appearance'), icon: Palette },
  { id: 'search', label: t('settings.sections.search'), icon: Search },
  { id: 'shortcuts', label: t('settings.sections.shortcuts'), icon: Keyboard },
  { id: 'ai', label: t('settings.sections.ai'), icon: Bot },
  { id: 'plugins', label: t('settings.sections.plugins'), icon: Puzzle },
  { id: 'market', label: t('settings.sections.market'), icon: Download },
  { id: 'about', label: t('settings.sections.about'), icon: Info },
]);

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

/** 主题选项 */
const themeOptions = computed(() => [
  { value: 'system' as ThemeMode, label: t('settings.appearance.followSystem'), desc: t('settings.appearance.followSystemDesc') },
  { value: 'light' as ThemeMode, label: t('settings.appearance.light'), desc: t('settings.appearance.lightDesc') },
  { value: 'dark' as ThemeMode, label: t('settings.appearance.dark'), desc: t('settings.appearance.darkDesc') },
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
    list = list.filter((p) => getPluginCategory(p) === marketCategory.value);
  }
  // 搜索过滤
  const q = marketSearch.value.toLowerCase().trim();
  if (q) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.features.some((f) => f.cmds.some((c) => typeof c === 'string' && c.toLowerCase().includes(q)))
    );
  }
  return list;
});

/** 已安装且 installed=true 的插件 */
const installedPlugins = computed(() => pluginsStore.plugins.filter((p) => p.installed));

/** 未安装的插件（市场中显示的可安装项） */
const uninstalledPlugins = computed(() => pluginsStore.plugins.filter((p) => !p.installed));

/** 卸载插件 */
async function handleUninstallPlugin(id: string) {
  try {
    await pluginsStore.removePlugin(id);
  } catch (e) {
    console.error('卸载插件失败:', e);
  }
}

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
  id: number;
  shortcut: string;
  keyword: string;
  pluginId: string;
  commandName: string;
  matchLabel: string;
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
    const list = await invoke<Array<{
      id: string;
      name: string;
      keyword: string;
      kind: string;
      enabled: boolean;
    }>>('list_web_quick_features');
    webQuickCommands.value = (list || [])
      .filter((f) => f.enabled)
      .map((f) => ({
        pluginId: 'web-launcher',
        commandName: f.id,
        title: f.name,
        pluginName: t('webLauncher.title'),
        keywords: [f.keyword, f.name, f.kind === 'search' ? t('webLauncher.search') : t('webLauncher.directLink')],
        icon: 'external-link',
      }));
  } catch {
    webQuickCommands.value = [];
  }
}

/** 构建所有可搜索的命令列表 */
const allSearchableCommands = computed(() => {
  const list: Array<SearchableCommand & { icon: string }> = [];
  for (const plugin of pluginsStore.plugins) {
    // 仅启用且已安装的插件可绑定，避免注册后按键无效果
    if (!plugin.installed || !plugin.enabled) continue;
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
  if (!best) return false;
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
    } catch (e) {
      shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
    }
  }
}

/** 冲突检测 — 检查快捷键是否与其他绑定、Launcher 或超级面板冲突 */
function checkConflict(binding: ShortcutBinding): string | null {
  if (!binding.shortcut) return null;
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
    if (other.id === binding.id) continue;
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
    } catch (e) {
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
      } catch (e) {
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
  } catch (e) {
    binding.shortcut = previous;
    shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
  }
}

/** 获取插件图标组件 */
function getPluginIcon(iconName: string): Component {
  return getPluginIconComponent(iconName);
}

/** 更新主题设置 */
async function updateTheme(theme: ThemeMode) {
  try {
    await settingsStore.updateSetting('theme', theme);
  } catch (e) {
    console.error('更新主题失败:', e);
  }
}

/** 更新语言设置 */
async function updateLanguage(lang: string) {
  try {
    await settingsStore.updateSetting('language', lang);
  } catch (e) {
    console.error('更新语言失败:', e);
  }
}

/** 切换插件展开状态 */
function toggleExpand(id: string) {
  expandedPluginId.value = expandedPluginId.value === id ? null : id;
}

/** 切换插件启用状态 */
async function handleTogglePlugin(plugin: PluginInfo) {
  try {
    await pluginsStore.togglePlugin(plugin.id, !plugin.enabled);
  } catch (e) {
    console.error('切换插件状态失败:', e);
  }
}

/** 重新安装插件 */
async function handleReinstall(id: string) {
  try {
    await pluginsStore.installPlugin(id);
  } catch (e) {
    console.error('重新安装插件失败:', e);
  }
}

/** 从目录路径安装第三方插件 */
async function installFromPath(sourcePath: string) {
  if (!sourcePath || isInstalling.value) return;
  isInstalling.value = true;
  installMessage.value = null;
  try {
    const id = await pluginsStore.installThirdParty(sourcePath);
    installMessage.value = t('settings.install.success', { id });
  } catch (e) {
    installMessage.value = t('settings.install.failed', {
      error: e instanceof Error ? e.message : String(e),
    });
    console.error('安装插件失败:', e);
  } finally {
    isInstalling.value = false;
  }
}

/** 打开目录选择对话框并安装插件 */
async function handleInstallPlugin() {
  try {
    const path = await pickPluginDirectory();
    if (path) await installFromPath(path);
  } catch (e) {
    installMessage.value = t('settings.install.failed', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

/** 处理拖拽安装 */
async function handleDropInstall(paths: string[]) {
  if (paths.length === 0) return;
  await installFromPath(paths[0]);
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
      if (!item.shortcut) continue;
      const plugin = pluginsStore.plugins.find(p => p.id === item.plugin_id);
      const feature = plugin?.features.find(f => f.code === item.command_name);
      const webCmd = webQuickCommands.value.find(
        (c) => c.pluginId === item.plugin_id && c.commandName === item.command_name,
      );
      // 标题：从 feature.cmds 中取第一个字符串，或用 feature.code
      const featureTitle = feature ? (feature.cmds.find((c): c is string => typeof c === 'string') || feature.code) : undefined;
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
  } catch (e) {
    console.error('加载插件快捷键失败:', e);
  }
}

// ─── 超级面板配置状态 ───
const superPanelMouseEnabled = ref(true);
const superPanelMouseThreshold = ref(450);
const superPanelMiddleClickEnabled = ref(false);
const accessibilityGranted = ref(true);
/** 辅助功能诊断详情（路径不一致时用于提示） */
const accessibilityStatus = ref<AccessibilityStatus | null>(null);

/** 是否为设置分离独立窗口 */
const isStandalone = ref(false);
/** 分离窗是否置顶 */
const isPinned = ref(false);
let isOpeningDetach = false;

/** 标题栏拖拽处理（支持原生拖动窗口） */
async function handleHeaderMouseDown(e: MouseEvent) {
  if ((e.target as HTMLElement).closest('button')) return;
  if (e.button !== 0) return;
  try {
    const win = getCurrentWebviewWindow();
    await win.startDragging();
  } catch {
    // 忽略拖拽异常
  }
}

/** 返回 Launcher（仅主窗口有效；独立窗用关闭按钮） */
function goBack() {
  if (!isStandalone.value) {
    router.push('/');
  }
}

/** 关闭设置独立窗口（与插件分离窗一致：destroy） */
async function closeWindow() {
  try {
    const win = getCurrentWebviewWindow();
    await win.destroy();
  } catch {
    // 忽略
  }
}

/** 切换钉住状态（always on top） */
async function togglePin() {
  try {
    const win = getCurrentWebviewWindow();
    isPinned.value = !isPinned.value;
    await win.setAlwaysOnTop(isPinned.value);
  } catch {
    // 忽略
  }
}

/** 加载超级面板配置 */
async function loadSuperPanelConfig() {
  try {
    superPanelMouseEnabled.value = await getSuperPanelMouseEnabled();
    superPanelMouseThreshold.value = await getSuperPanelMouseThreshold();
    superPanelMiddleClickEnabled.value = await getSuperPanelMiddleClickEnabled();
    await refreshAccessibilityStatus();
  } catch (e) {
    console.error('加载超级面板配置失败:', e);
  }
}

/** 切换鼠标长按触发开关 */
async function toggleSuperPanelMouse(enabled: boolean) {
  superPanelMouseEnabled.value = enabled;
  try {
    await setSuperPanelMouseEnabled(enabled);
  } catch (e) {
    console.error('设置超级面板鼠标触发失败:', e);
  }
}

/** 切换鼠标中键触发开关 */
async function toggleSuperPanelMiddleClick(enabled: boolean) {
  superPanelMiddleClickEnabled.value = enabled;
  try {
    await setSuperPanelMiddleClickEnabled(enabled);
  } catch (e) {
    console.error('设置超级面板中键触发失败:', e);
  }
}

/** 更新鼠标长按阈值 */
async function updateMouseThreshold(value: number) {
  superPanelMouseThreshold.value = value;
  try {
    await setSuperPanelMouseThreshold(value);
  } catch (e) {
    console.error('设置超级面板阈值失败:', e);
  }
}

/** 请求辅助功能权限 */
async function handleRequestAccessibility() {
  try {
    const granted = await requestAccessibilityPermission();
    accessibilityGranted.value = granted;
    await refreshAccessibilityStatus();
  } catch (e) {
    console.error('请求辅助功能权限失败:', e);
  }
}

/** 刷新权限状态（含可执行路径诊断） */
async function refreshAccessibilityStatus() {
  try {
    const status = await getAccessibilityStatus();
    accessibilityStatus.value = status;
    accessibilityGranted.value = status.trusted;
  } catch (e) {
    console.error('检查权限失败:', e);
  }
}

/** 打开系统辅助功能设置 */
async function handleOpenAccessibilitySettings() {
  try {
    await openAccessibilitySettings();
  } catch (e) {
    console.error('打开辅助功能设置失败:', e);
  }
}

/**
 * 将设置页分离为独立窗口（对齐插件分离交互）
 * 1. 在主窗旁创建独立设置窗
 * 2. 主窗回首页并隐藏，下次唤醒直接显示 launcher
 */
async function detachSettingsWindow() {
  if (isStandalone.value || isOpeningDetach) return;
  isOpeningDetach = true;
  try {
    const label = `settings-${Date.now()}`;
    const tab = activeSection.value;
    const settingsUrl = `/#/settings?tab=${encodeURIComponent(tab)}&standalone=1`;

    const mainWin = getCurrentWebviewWindow();
    const scaleFactor = await mainWin.scaleFactor();
    const mainPos = await mainWin.outerPosition();
    const mainSize = await mainWin.outerSize();
    const logicalW = Math.round(mainSize.width / scaleFactor);
    const logicalH = Math.round(mainSize.height / scaleFactor);
    const logicalX = Math.round(mainPos.x / scaleFactor);
    const logicalY = Math.round(mainPos.y / scaleFactor);

    const win = new WebviewWindow(label, {
      url: settingsUrl,
      title: t('settings.title'),
      width: Math.max(720, logicalW),
      height: Math.max(520, logicalH),
      minWidth: 640,
      minHeight: 420,
      resizable: true,
      x: logicalX + 12,
      y: logicalY - 12,
      decorations: false,
      transparent: true,
      shadow: true,
      visible: true,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 16,
        state: EffectState.Active,
      },
    });
    win.once('tauri://created', () => {
      console.info('[settings] 独立窗口已创建:', label);
    });
    win.once('tauri://error', (err) => {
      console.error('设置分离窗口创建失败:', err);
    });

    // 与插件分离一致：主窗先回到首页再隐藏
    await router.replace('/');
    await hideWindow();
  } catch (e) {
    console.error('分离设置窗口失败:', e);
  } finally {
    isOpeningDetach = false;
  }
}

/** 清空最近使用记录 */
const clearRecentSuccess = ref(false);
async function handleClearRecentUsage() {
  try {
    await settingsStore.updateSetting('recent_usage', '[]');
    clearRecentSuccess.value = true;
    setTimeout(() => {
      clearRecentSuccess.value = false;
    }, 2500);
  } catch (e) {
    console.error('清空最近使用记录失败:', e);
  }
}

/** 更新面板不透明度 */
async function updateSuperPanelOpacity(val: number) {
  await settingsStore.updateSetting('super_panel_opacity', String(val));
}

/** 更新背景模糊度 */
async function updateSuperPanelBlur(val: number) {
  await settingsStore.updateSetting('super_panel_blur', String(val));
}

/** 切换最近使用展示开关 */
async function toggleSuperPanelShowRecents(enabled: boolean) {
  await settingsStore.updateSetting('super_panel_show_recents', String(enabled));
}

/** 切换剪贴板预览卡片展示开关 */
async function toggleSuperPanelShowClipboard(enabled: boolean) {
  await settingsStore.updateSetting('super_panel_show_clipboard', String(enabled));
}

// ── 超级面板常用工具管理 ──
const selectedToolToAdd = ref('');
const resetQuickToolsSuccess = ref(false);

/** 获取当前配置的常用工具完整列表（含插件信息） */
const activeQuickTools = computed(() => {
  return settingsStore.superPanelQuickTools.map((id) => {
    const plugin = pluginsStore.plugins.find((p) => p.id === id);
    return {
      id,
      name: plugin?.name || id,
      icon: plugin?.icon || 'puzzle',
    };
  });
});

/** 可供添加到常用的候选插件列表（排除已添加项） */
const availableToolsToAdd = computed(() => {
  const currentSet = new Set(settingsStore.superPanelQuickTools);
  return pluginsStore.plugins.filter((p) => !currentSet.has(p.id));
});

/** 上移常用工具 */
async function moveQuickToolUp(index: number) {
  if (index <= 0) return;
  const list = [...settingsStore.superPanelQuickTools];
  const [item] = list.splice(index, 1);
  list.splice(index - 1, 0, item);
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
}

/** 下移常用工具 */
async function moveQuickToolDown(index: number) {
  if (index >= settingsStore.superPanelQuickTools.length - 1) return;
  const list = [...settingsStore.superPanelQuickTools];
  const [item] = list.splice(index, 1);
  list.splice(index + 1, 0, item);
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
}

/** 移除常用工具 */
async function removeQuickTool(id: string) {
  if (settingsStore.superPanelQuickTools.length <= 1) return;
  const list = settingsStore.superPanelQuickTools.filter((t) => t !== id);
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
}

/** 添加常用工具 */
async function addQuickTool() {
  if (!selectedToolToAdd.value) return;
  const list = [...settingsStore.superPanelQuickTools, selectedToolToAdd.value];
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(list));
  selectedToolToAdd.value = '';
}

/** 恢复默认常用工具 */
async function resetDefaultQuickTools() {
  const defaults = [
    'screenshot',
    'clipboard-history',
    'translator',
    'ai-chat',
    'memo',
    'calc-pad',
    'system-info',
    'json-formatter',
  ];
  await settingsStore.updateSetting('super_panel_quick_tools', JSON.stringify(defaults));
  resetQuickToolsSuccess.value = true;
  setTimeout(() => {
    resetQuickToolsSuccess.value = false;
  }, 2500);
}

/** 更新全局唤起快捷键 */
async function handleSetLauncherShortcut(shortcut: string) {
  shortcutError.value = null;
  try {
    await settingsStore.updateGlobalShortcut(shortcut);
  } catch (e) {
    shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
  }
}

/** 更新超级面板快捷键 */
async function handleSetSuperPanelShortcut(shortcut: string) {
  shortcutError.value = null;
  try {
    await settingsStore.updateSuperPanelShortcut(shortcut);
  } catch (e) {
    shortcutError.value = e instanceof Error ? e.message : t('settings.shortcuts.setFailed');
  }
}

/* handleSetPluginShortcut 已合并到 saveBindingShortcut */

/** Esc：主窗返回；独立窗关闭。⌘D 分离设置窗 */
useKeyboard([
  {
    key: 'Escape',
    handler: () => {
      if (isStandalone.value) {
        void closeWindow();
      } else {
        goBack();
      }
    },
    fireInInput: true,
  },
  {
    key: 'd',
    meta: true,
    handler: () => {
      if (!isStandalone.value) void detachSettingsWindow();
    },
    fireInInput: true,
  },
]);

onMounted(async () => {
  try {
    const win = getCurrentWebviewWindow();
    isStandalone.value =
      Boolean(win.label && win.label !== 'launcher') || route.query.standalone === '1';
    if (isStandalone.value) {
      try {
        isPinned.value = await win.isAlwaysOnTop();
      } catch (e) {
        console.warn('[settings] 获取置顶状态失败:', e);
      }
    }
  } catch {
    isStandalone.value = route.query.standalone === '1';
  }

  // 先加载设置与插件列表，再解析绑定显示名，避免竞态导致命名变成 command_name
  await Promise.all([
    settingsStore.loadSettings(),
    pluginsStore.loadPlugins(),
  ]);
  await loadWebQuickCommands();
  await loadPluginShortcuts();
  void loadSuperPanelConfig();

  try {
    const win = getCurrentWebviewWindow();
    unlistenDragDrop = await win.onDragDropEvent((event) => {
      if (activeSection.value !== 'plugins') return;
      if (event.payload.type === 'over') {
        isDragOver.value = true;
      } else if (event.payload.type === 'leave') {
        isDragOver.value = false;
      } else if (event.payload.type === 'drop') {
        isDragOver.value = false;
        void handleDropInstall(event.payload.paths);
      }
    });
  } catch {
    // 非 Tauri 环境忽略
  }
});

onUnmounted(() => {
  if (unlistenDragDrop) void unlistenDragDrop();
});
</script>

<template>
  <div class="settings-view">
    <!-- 顶栏：独立窗隐藏返回、显示置顶/关闭（对齐插件分离） -->
    <header
      class="settings-header"
      data-tauri-drag-region
      @mousedown="handleHeaderMouseDown"
    >
      <button
        v-if="!isStandalone"
        class="back-btn"
        @click="goBack"
        :title="$t('common.back')"
      >
        <ArrowLeft :size="16" />
      </button>
      <h1 class="settings-title" data-tauri-drag-region>{{ $t('settings.title') }}</h1>
      <div class="header-actions">
        <button
          v-if="isStandalone"
          class="detach-btn"
          :class="{ active: isPinned }"
          :title="isPinned ? $t('settings.unpinWindow') : $t('settings.pinWindow')"
          @click="togglePin"
        >
          <PinOff v-if="isPinned" :size="15" />
          <Pin v-else :size="15" />
        </button>
        <button
          v-if="!isStandalone"
          class="detach-btn"
          :title="$t('settings.detachWindow', { shortcut: formatShortcut('meta+d') })"
          @click="detachSettingsWindow"
        >
          <ExternalLink :size="15" />
        </button>
        <button
          v-if="isStandalone"
          class="detach-btn close-btn"
          :title="$t('settings.closeWindow')"
          @click="closeWindow"
        >
          <X :size="15" />
        </button>
      </div>
    </header>

    <div class="settings-body">
      <!-- 左侧导航 -->
      <nav class="settings-nav">
        <button
          v-for="section in sections"
          :key="section.id"
          :class="['nav-item', { active: activeSection === section.id }]"
          @click="activeSection = section.id"
        >
          <component :is="section.icon" :size="16" class="nav-icon" />
          <span class="nav-label">{{ section.label }}</span>
        </button>
      </nav>

      <!-- 右侧内容 -->
      <main class="settings-content">

        <!-- ═══════════ 通用 ═══════════ -->
        <section v-if="activeSection === 'general'" class="settings-section">
          <div class="section-header">
            <Settings :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.general.title') }}</h2>
              <p class="section-desc">{{ $t('settings.general.desc') }}</p>
            </div>
          </div>

          <div class="setting-group">
            <div class="setting-row">
              <div class="setting-info">
                <Globe :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.general.language') }}</span>
                  <span class="setting-desc">{{ $t('settings.general.languageDesc') }}</span>
                </div>
              </div>
              <AppSelect
                :model-value="settingsStore.language"
                :options="languageOptions"
                @change="updateLanguage(String($event))"
              />
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <MonitorSmartphone :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.general.startupBehavior') }}</span>
                  <span class="setting-desc">{{ $t('settings.general.startupDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input type="checkbox" checked disabled />
                <span class="toggle-slider" />
              </label>
            </div>
          </div>
        </section>

        <!-- ═══════════ 外观 ═══════════ -->
        <section v-if="activeSection === 'appearance'" class="settings-section">
          <div class="section-header">
            <Palette :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.appearance.title') }}</h2>
              <p class="section-desc">{{ $t('settings.appearance.desc') }}</p>
            </div>
          </div>

          <div class="setting-group">
            <h3 class="group-title">{{ $t('settings.appearance.theme') }}</h3>
            <div class="theme-picker">
              <button
                v-for="opt in themeOptions"
                :key="opt.value"
                :class="['theme-option', { active: settingsStore.theme === opt.value }]"
                @click="updateTheme(opt.value)"
              >
                <span class="theme-label">{{ opt.label }}</span>
                <span class="theme-desc">{{ opt.desc }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- ═══════════ 搜索 ═══════════ -->
        <section v-if="activeSection === 'search'" class="settings-section">
          <div class="section-header">
            <Search :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.search.title') }}</h2>
              <p class="section-desc">{{ $t('settings.search.desc') }}</p>
            </div>
          </div>

          <div class="setting-group">
            <div class="setting-row">
              <div class="setting-info">
                <Eye :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.search.fileSearch') }}</span>
                  <span class="setting-desc">{{ $t('settings.search.fileSearchDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="settingsStore.fileSearchEnabled"
                  @change="settingsStore.updateSetting('file_search_enabled', ($event.target as HTMLInputElement).checked ? 'true' : 'false')"
                />
                <span class="toggle-slider" />
              </label>
            </div>

          </div>
        </section>

        <!-- ═══════════ 快捷键 ═══════════ -->
        <section v-if="activeSection === 'shortcuts'" class="settings-section">
          <div class="section-header compact-header">
            <Keyboard :size="18" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.shortcuts.title') }}</h2>
              <p class="section-desc">{{ $t('settings.shortcuts.desc') }}</p>
            </div>
          </div>

          <p v-if="shortcutError" class="shortcut-error">
            <AlertTriangle :size="14" style="vertical-align: middle; margin-right: 4px;" />
            {{ shortcutError }}
          </p>

          <div class="setting-group">
            <h3 class="group-title">{{ $t('settings.shortcuts.system') }}</h3>
            <div class="hk-table">
              <div
                v-for="shortcut in globalShortcuts"
                :key="shortcut.action"
                class="hk-row"
              >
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
              <h3 class="group-title">{{ $t('settings.shortcuts.pluginBindings') }}</h3>
              <button class="add-binding-btn" @click="addBinding" :title="$t('settings.shortcuts.addBinding')">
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
                    type="text"
                    class="hk-keyword-input"
                    :class="{ 'has-match': !!binding.pluginId }"
                    v-model="binding.keyword"
                    @input="onKeywordInput(binding)"
                    @focus="onKeywordFocus(binding)"
                    @blur="onKeywordBlur(binding)"
                    :placeholder="binding.matchLabel || $t('settings.shortcuts.keywordPlaceholder')"
                  />
                  <!-- 已绑定命令时显示标签 -->
                  <span v-if="binding.matchLabel && !binding.keyword" class="binding-match-tag">{{ binding.matchLabel }}</span>
                  <!-- 有快捷键但未绑命令时显示提示（下拉展开时隐藏避免挤压） -->
                  <span v-if="binding.shortcut && !binding.pluginId && focusedBindingId !== binding.id" class="binding-pending-hint">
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
                      <component :is="getPluginIcon(allSearchableCommands.find(c => c.pluginId === match.pluginId)?.icon || 'puzzle')" :size="13" />
                      <span class="match-plugin">{{ match.pluginName }}</span>
                      <span class="match-arrow">→</span>
                      <span class="match-title">{{ match.title }}</span>
                    </div>
                  </div>
                </div>
                <button class="binding-remove-btn" @click="removeBinding(binding)" :title="$t('common.delete')">
                  <X :size="13" />
                </button>
              </div>
            </div>

            <p v-else class="empty-hint">
              {{ $t('settings.shortcuts.emptyHint') }}
            </p>

            <details v-if="allSearchableCommands.length > 0" class="command-reference">
              <summary class="reference-summary">{{ $t('settings.shortcuts.commandReference') }}</summary>
              <div class="reference-list">
                <div
                  v-for="cmd in allSearchableCommands"
                  :key="`${cmd.pluginId}-${cmd.commandName}`"
                  class="reference-item"
                >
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

        <!-- ═══════════ 超级面板 ═══════════ -->
        <section v-if="activeSection === 'super-panel'" class="settings-section">
          <div class="section-header">
            <Sparkles :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.superPanel.title') }}</h2>
              <p class="section-desc">{{ $t('settings.superPanel.desc') }}</p>
            </div>
          </div>

          <!-- 1. 唤醒与触发方式 -->
          <div class="setting-group">
            <h3 class="group-title">{{ $t('settings.superPanel.groupTrigger') }}</h3>

            <!-- 超级面板快捷键 -->
            <div class="hk-table">
              <div class="hk-row">
                <span class="hk-name">{{ $t('settings.superPanel.shortcut') }}</span>
                <ShortcutRecorder
                  compact
                  :model-value="settingsStore.superPanelShortcut || 'Option+C'"
                  @update:model-value="handleSetSuperPanelShortcut"
                />
              </div>
            </div>

            <!-- 鼠标长按触发开关 -->
            <div class="setting-row">
              <div class="setting-info">
                <Mouse :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.mouseEnabled') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.mouseEnabledDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="superPanelMouseEnabled"
                  @change="toggleSuperPanelMouse(($event.target as HTMLInputElement).checked)"
                />
                <span class="toggle-slider" />
              </label>
            </div>

            <!-- 长按阈值 -->
            <div class="setting-row" v-if="superPanelMouseEnabled">
              <div class="setting-info">
                <Timer :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.mouseThreshold') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.mouseThresholdDesc') }}</span>
                </div>
              </div>
              <div class="temp-control">
                <input
                  type="range"
                  class="temp-slider"
                  :value="superPanelMouseThreshold"
                  min="50"
                  max="1000"
                  step="50"
                  @input="updateMouseThreshold(parseInt(($event.target as HTMLInputElement).value))"
                />
                <span class="temp-value">{{ superPanelMouseThreshold }}ms</span>
              </div>
            </div>

            <!-- 鼠标中键触发开关 -->
            <div class="setting-row">
              <div class="setting-info">
                <Mouse :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.middleClickEnabled') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.middleClickEnabledDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="superPanelMiddleClickEnabled"
                  @change="toggleSuperPanelMiddleClick(($event.target as HTMLInputElement).checked)"
                />
                <span class="toggle-slider" />
              </label>
            </div>

            <!-- 辅助功能权限状态（始终显示，便于排查授权） -->
            <div class="setting-row permission-row">
              <div class="setting-info">
                <Shield :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.accessibilityPermission') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.accessibilityDesc') }}</span>
                </div>
              </div>
              <div class="permission-status">
                <span v-if="accessibilityGranted" class="permission-granted">
                  <CheckCircle2 :size="14" /> {{ $t('settings.superPanel.granted') }}
                </span>
                <div v-else class="permission-actions">
                  <button class="permission-btn" @click="handleRequestAccessibility">
                    {{ $t('settings.superPanel.requestPermission') }}
                  </button>
                  <button class="permission-btn-secondary" @click="refreshAccessibilityStatus">
                    {{ $t('settings.superPanel.checkPermission') }}
                  </button>
                  <button class="permission-btn-secondary" @click="handleOpenAccessibilitySettings">
                    {{ $t('settings.superPanel.openSystemSettings') }}
                  </button>
                </div>
              </div>
            </div>
            <!-- 未授权时展示当前进程路径，说明与 .app 勾选不是同一身份 -->
            <div
              v-if="accessibilityStatus && !accessibilityStatus.trusted"
              class="a11y-hint"
            >
              <p class="a11y-hint-title">{{ $t('settings.superPanel.a11yMismatchTitle') }}</p>
              <code class="a11y-path">{{ accessibilityStatus.executable_path }}</code>
              <p class="a11y-hint-body">{{ accessibilityStatus.hint }}</p>
            </div>
          </div>

          <!-- 2. 面板外观与质感 -->
          <div class="setting-group">
            <h3 class="group-title">{{ $t('settings.superPanel.groupAppearance') }}</h3>

            <!-- 不透明度滑块 -->
            <div class="setting-row">
              <div class="setting-info">
                <Sliders :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.opacity') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.opacityDesc') }}</span>
                </div>
              </div>
              <div class="temp-control">
                <input
                  type="range"
                  class="temp-slider"
                  :value="settingsStore.superPanelOpacity"
                  min="50"
                  max="100"
                  step="5"
                  @input="updateSuperPanelOpacity(parseInt(($event.target as HTMLInputElement).value))"
                />
                <span class="temp-value">{{ settingsStore.superPanelOpacity }}%</span>
              </div>
            </div>

            <!-- 背景模糊度滑块 -->
            <div class="setting-row">
              <div class="setting-info">
                <Layers :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.blur') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.blurDesc') }}</span>
                </div>
              </div>
              <div class="temp-control">
                <input
                  type="range"
                  class="temp-slider"
                  :value="settingsStore.superPanelBlur"
                  min="10"
                  max="40"
                  step="2"
                  @input="updateSuperPanelBlur(parseInt(($event.target as HTMLInputElement).value))"
                />
                <span class="temp-value">{{ settingsStore.superPanelBlur }}px</span>
              </div>
            </div>

            <!-- 提示文案 -->
            <div class="sp-settings-tip">
              {{ $t('settings.superPanel.appearanceTip') }}
            </div>
          </div>

          <!-- 3. 工作台内容定制 -->
          <div class="setting-group">
            <h3 class="group-title">{{ $t('settings.superPanel.groupContent') }}</h3>

            <!-- “最近使用”开关 -->
            <div class="setting-row">
              <div class="setting-info">
                <Timer :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.showRecents') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.showRecentsDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="settingsStore.superPanelShowRecents"
                  @change="toggleSuperPanelShowRecents(($event.target as HTMLInputElement).checked)"
                />
                <span class="toggle-slider" />
              </label>
            </div>

            <!-- “剪贴板最新”开关 -->
            <div class="setting-row">
              <div class="setting-info">
                <ClipboardList :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.showClipboard') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.showClipboardDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="settingsStore.superPanelShowClipboard"
                  @change="toggleSuperPanelShowClipboard(($event.target as HTMLInputElement).checked)"
                />
                <span class="toggle-slider" />
              </label>
            </div>

            <!-- 清空最近使用记录 -->
            <div class="setting-row">
              <div class="setting-info">
                <RotateCcw :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.superPanel.clearRecents') }}</span>
                  <span class="setting-desc">{{ $t('settings.superPanel.clearRecentsDesc') }}</span>
                </div>
              </div>
              <button class="permission-btn-secondary" @click="handleClearRecentUsage">
                <Check :size="12" v-if="clearRecentSuccess" />
                <span>{{ clearRecentSuccess ? $t('settings.superPanel.clearRecentsSuccess') : $t('settings.superPanel.clearRecentsBtn') }}</span>
              </button>
            </div>
          </div>

          <!-- 4. 常用工具自定义与排序 -->
          <div class="setting-group">
            <div class="group-header-with-action">
              <div>
                <h3 class="group-title">{{ $t('settings.superPanel.customQuickTools') }}</h3>
                <p class="setting-desc">{{ $t('settings.superPanel.customQuickToolsDesc') }}</p>
              </div>
              <button class="permission-btn-secondary" @click="resetDefaultQuickTools">
                <Check :size="12" v-if="resetQuickToolsSuccess" />
                <RotateCcw :size="12" v-else />
                <span>{{ resetQuickToolsSuccess ? $t('settings.superPanel.resetDefaultToolsSuccess') : $t('settings.superPanel.resetDefaultTools') }}</span>
              </button>
            </div>

            <!-- 当前已配置的常用工具列表 -->
            <div class="sp-tool-sort-list">
              <div
                v-for="(tool, idx) in activeQuickTools"
                :key="tool.id"
                class="sp-tool-sort-item"
              >
                <div class="sp-tool-sort-left">
                  <span class="sp-tool-sort-index">{{ idx + 1 }}</span>
                  <div class="sp-tool-sort-icon">
                    <component :is="getPluginIcon(tool.icon)" :size="15" />
                  </div>
                  <span class="sp-tool-sort-name">{{ tool.name }}</span>
                  <span class="sp-tool-sort-id">{{ tool.id }}</span>
                </div>
                <div class="sp-tool-sort-actions">
                  <button
                    class="sp-sort-btn"
                    :disabled="idx === 0"
                    :title="$t('settings.superPanel.moveUp')"
                    @click="moveQuickToolUp(idx)"
                  >
                    <ArrowUp :size="13" />
                  </button>
                  <button
                    class="sp-sort-btn"
                    :disabled="idx === activeQuickTools.length - 1"
                    :title="$t('settings.superPanel.moveDown')"
                    @click="moveQuickToolDown(idx)"
                  >
                    <ArrowDown :size="13" />
                  </button>
                  <button
                    class="sp-sort-btn danger"
                    :disabled="activeQuickTools.length <= 1"
                    :title="$t('settings.superPanel.removeTool')"
                    @click="removeQuickTool(tool.id)"
                  >
                    <X :size="13" />
                  </button>
                </div>
              </div>
            </div>

            <!-- 添加新工具行 -->
            <div class="sp-add-tool-row" v-if="availableToolsToAdd.length > 0">
              <AppSelect
                v-model="selectedToolToAdd"
                :options="availableToolsToAdd.map((p) => ({ value: p.id, label: `${p.name} (${p.id})` }))"
                :placeholder="$t('settings.superPanel.selectToolToAdd')"
                style="flex: 1; min-width: 0"
              />
              <button
                class="sp-add-tool-btn"
                :disabled="!selectedToolToAdd"
                @click="addQuickTool"
              >
                <Plus :size="13" />
                <span>{{ $t('settings.superPanel.addTool') }}</span>
              </button>
            </div>
            <div class="sp-all-added-hint" v-else>
              <span>{{ $t('settings.superPanel.allToolsAdded') }}</span>
            </div>
          </div>
        </section>

        <!-- ═══════════ AI 配置 ═══════════ -->
        <section v-if="activeSection === 'ai'" class="settings-section">
          <div class="section-header">
            <Bot :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.ai.title') }}</h2>
              <p class="section-desc">{{ $t('settings.ai.desc') }}</p>
            </div>
          </div>

          <div class="setting-group">
            <!-- AI 总开关 -->
            <div class="setting-row">
              <div class="setting-info">
                <Power :size="16" class="setting-row-icon" />
                <span class="setting-label">{{ $t('settings.ai.enabled') }}</span>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="settingsStore.aiEnabled"
                  @change="settingsStore.updateSetting('ai_enabled', ($event.target as HTMLInputElement).checked ? 'true' : 'false')"
                />
                <span class="toggle-slider" />
              </label>
            </div>

            <!-- 深度思考模式 (Reasoning) -->
            <div class="setting-row">
              <div class="setting-info">
                <Brain :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.ai.reasoning') }}</span>
                  <span class="setting-desc">{{ $t('settings.ai.reasoningDesc') }}</span>
                </div>
              </div>
              <label class="toggle">
                <input
                  type="checkbox"
                  :checked="settingsStore.aiReasoningEnabled"
                  @change="settingsStore.updateSetting('ai_reasoning_enabled', ($event.target as HTMLInputElement).checked ? 'true' : 'false')"
                />
                <span class="toggle-slider" />
              </label>
            </div>

            <!-- Provider 选择与自定义管理 -->
            <div class="setting-row">
              <div class="setting-info">
                <Cpu :size="16" class="setting-row-icon" />
                <span class="setting-label">{{ $t('settings.ai.provider') }}</span>
              </div>
              <div class="ai-provider-action-wrap">
                <AppSelect
                  :model-value="settingsStore.aiProvider"
                  :options="aiProviderOptions"
                  @change="handleAiProviderChange(String($event))"
                />
                <button
                  type="button"
                  class="icon-btn-secondary"
                  @click="openCustomModal()"
                  :title="$t('settings.ai.addCustomProvider')"
                >
                  <Plus :size="14" />
                </button>
              </div>
            </div>

            <!-- 已添加的自定义服务商列表卡片（如果存在） -->
            <div v-if="settingsStore.aiCustomProviders.length > 0" class="custom-providers-container">
              <div
                v-for="cp in settingsStore.aiCustomProviders"
                :key="cp.id"
                class="custom-provider-item"
                :class="{ active: settingsStore.aiProvider === cp.id }"
              >
                <div class="cp-left" @click="handleAiProviderChange(cp.id)">
                  <div class="cp-title-row">
                    <span class="cp-name">{{ cp.name }}</span>
                    <span v-if="settingsStore.aiProvider === cp.id" class="cp-badge-active">当前使用</span>
                  </div>
                  <span class="cp-url">{{ cp.baseUrl }}</span>
                  <span v-if="cp.defaultModel" class="cp-meta">默认模型: {{ cp.defaultModel }}</span>
                </div>
                <div class="cp-actions">
                  <button class="icon-btn-ghost" @click="openCustomModal(cp)" :title="$t('settings.ai.editCustomProvider')">
                    <Edit3 :size="13" />
                  </button>
                  <button class="icon-btn-ghost danger" @click="handleDeleteCustomProvider(cp.id)" :title="$t('common.delete')">
                    <Trash2 :size="13" />
                  </button>
                </div>
              </div>
            </div>

            <!-- API Key (支持查看明文) -->
            <div class="setting-row">
              <div class="setting-info">
                <Key :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.ai.apiKey') }}</span>
                  <span v-if="settingsStore.aiProvider === 'ollama'" class="setting-desc">
                    {{ $t('settings.ai.noKeyHint') }}
                  </span>
                </div>
              </div>
              <div class="api-key-input-wrapper">
                <input
                  :type="showApiKey ? 'text' : 'password'"
                  class="setting-input api-key-input"
                  :value="settingsStore.aiApiKey"
                  :placeholder="$t('settings.ai.apiKeyPlaceholder')"
                  :disabled="settingsStore.aiProvider === 'ollama'"
                  @input="settingsStore.updateSetting('ai_api_key', ($event.target as HTMLInputElement).value)"
                />
                <button
                  v-if="settingsStore.aiProvider !== 'ollama'"
                  type="button"
                  class="api-key-toggle-btn"
                  :title="showApiKey ? $t('settings.ai.hideApiKey') : $t('settings.ai.showApiKey')"
                  @click="showApiKey = !showApiKey"
                >
                  <EyeOff v-if="showApiKey" :size="14" />
                  <Eye v-else :size="14" />
                </button>
              </div>
            </div>

            <!-- Base URL：官方服务商自动隐藏并展示轻量端点提示；自定义服务商才出现输入框 -->
            <div v-if="!isOfficialProvider" class="setting-row">
              <div class="setting-info">
                <Link :size="16" class="setting-row-icon" />
                <span class="setting-label">{{ $t('settings.ai.baseUrl') }}</span>
              </div>
              <input
                type="text"
                class="setting-input"
                :value="settingsStore.aiBaseUrl"
                :placeholder="$t('settings.ai.baseUrlPlaceholder')"
                @input="settingsStore.updateSetting('ai_base_url', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div v-else class="official-endpoint-hint">
              <CheckCircle2 :size="13" class="hint-icon" />
              <span>官方端点: <code>{{ currentOfficialProvider?.defaultBaseUrl }}</code></span>
            </div>

            <!-- 默认模型：手写输入框 + 拉取按钮 + 最新推荐模型药丸标签 -->
            <div class="setting-row model-setting-row">
              <div class="setting-info">
                <Bot :size="16" class="setting-row-icon" />
                <div>
                  <span class="setting-label">{{ $t('settings.ai.model') }}</span>
                  <span class="setting-desc">{{ $t('settings.ai.recommendedModels') }}</span>
                </div>
              </div>
              <div class="model-control-area">
                <div class="model-input-group">
                  <input
                    type="text"
                    class="setting-input model-input-text"
                    :value="settingsStore.aiModel"
                    :placeholder="$t('settings.ai.modelPlaceholder')"
                    @input="settingsStore.updateSetting('ai_model', ($event.target as HTMLInputElement).value)"
                  />
                  <!-- 拉取模型图标按钮 -->
                  <button
                    type="button"
                    class="icon-btn-secondary fetch-icon-btn"
                    :disabled="isFetchingModels"
                    :title="$t('settings.ai.fetchModels')"
                    @click="handleFetchModels"
                  >
                    <RefreshCw :size="13" :class="{ 'spin-anim': isFetchingModels }" />
                  </button>
                </div>
                <!-- 推荐模型标签 -->
                <div v-if="recommendedModelTags.length > 0" class="model-tags-list">
                  <button
                    v-for="tag in recommendedModelTags"
                    :key="tag.value"
                    type="button"
                    class="model-tag-chip"
                    :class="{ active: settingsStore.aiModel === tag.value }"
                    :title="tag.label"
                    @click="settingsStore.updateSetting('ai_model', tag.value)"
                  >
                    {{ tag.value }}
                  </button>
                </div>
              </div>
            </div>
            <div v-if="fetchModelMsg" class="fetch-model-feedback">
              {{ fetchModelMsg }}
            </div>

            <!-- Max Tokens -->
            <div class="setting-row">
              <div class="setting-info">
                <Hash :size="16" class="setting-row-icon" />
                <span class="setting-label">{{ $t('settings.ai.maxTokens') }}</span>
              </div>
              <input
                type="number"
                class="setting-input setting-input-narrow"
                :value="settingsStore.aiMaxTokens"
                min="256"
                max="65536"
                step="256"
                @input="settingsStore.updateSetting('ai_max_tokens', ($event.target as HTMLInputElement).value)"
              />
            </div>

            <!-- Temperature -->
            <div class="setting-row">
              <div class="setting-info">
                <Thermometer :size="16" class="setting-row-icon" />
                <span class="setting-label">{{ $t('settings.ai.temperature') }}</span>
              </div>
              <div class="temp-control">
                <input
                  type="range"
                  class="temp-slider"
                  :value="settingsStore.aiTemperature"
                  min="0"
                  max="1"
                  step="0.1"
                  @input="settingsStore.updateSetting('ai_temperature', ($event.target as HTMLInputElement).value)"
                />
                <span class="temp-value">{{ settingsStore.aiTemperature }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- ═══════════ 已安装插件 ═══════════ -->
        <section v-if="activeSection === 'plugins'" class="settings-section">
          <div class="section-header">
            <Puzzle :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.plugins.title') }}</h2>
              <p class="section-desc">{{ $t('settings.plugins.desc') }}</p>
            </div>
          </div>

          <div v-if="pluginsStore.isLoading" class="empty-hint">{{ $t('settings.plugins.loadingPlugins') }}</div>
          <div v-else-if="installedPlugins.length === 0" class="empty-hint">{{ $t('settings.plugins.noPlugins') }}</div>

          <ul v-else class="plugin-list">
            <li v-for="plugin in installedPlugins" :key="plugin.id" class="plugin-item">
              <div class="plugin-header" @click="toggleExpand(plugin.id)">
                <div class="plugin-icon-wrap">
                  <component :is="getPluginIcon(plugin.icon || 'puzzle')" :size="20" />
                </div>
                <div class="plugin-info">
                  <div class="plugin-name-row">
                    <span class="plugin-name">{{ plugin.name }}</span>
                    <span class="plugin-version">v{{ plugin.version }}</span>
                    <span v-if="plugin.builtin" class="plugin-badge builtin">{{ $t('settings.plugins.builtin') }}</span>
                    <span v-else class="plugin-badge third-party">{{ $t('settings.plugins.thirdParty') }}</span>
                  </div>
                  <span class="plugin-desc">{{ plugin.description }}</span>
                </div>
                <div class="plugin-actions" @click.stop>
                  <!-- 启用/禁用开关 -->
                  <label class="toggle">
                    <input type="checkbox" :checked="plugin.enabled" @change="handleTogglePlugin(plugin)" />
                    <span class="toggle-slider" />
                  </label>
                  <!-- 卸载按钮 -->
                  <button
                    class="uninstall-btn"
                    :title="$t('common.uninstall')"
                    @click="handleUninstallPlugin(plugin.id)"
                  >
                    <Trash2 :size="13" />
                  </button>
                </div>
                <component
                  :is="expandedPluginId === plugin.id ? ChevronDown : ChevronRight"
                  :size="16"
                  class="expand-icon"
                />
              </div>

              <!-- 插件详情 -->
              <div v-if="expandedPluginId === plugin.id" class="plugin-detail">
                <div class="detail-grid">
                  <div class="detail-item">
                    <span class="detail-label">{{ $t('common.author') }}</span>
                    <span class="detail-value">{{ plugin.author }}</span>
                  </div>
                  <div class="detail-item">
                    <span class="detail-label">{{ $t('common.version') }}</span>
                    <span class="detail-value">{{ plugin.version }}</span>
                  </div>
                  <div class="detail-item">
                    <span class="detail-label">{{ $t('settings.plugins.type') }}</span>
                    <span class="detail-value">{{ plugin.builtin ? $t('settings.plugins.builtinPlugin') : $t('settings.plugins.thirdPartyPlugin') }}</span>
                  </div>
                  <div class="detail-item">
                    <span class="detail-label">{{ $t('settings.plugins.permissions') }}</span>
                    <span class="detail-value">{{ plugin.permissions.length ? plugin.permissions.join(', ') : $t('settings.plugins.noPermissions') }}</span>
                  </div>
                </div>
                <div v-if="plugin.features.length > 0" class="commands-section">
                  <span class="detail-section-title">{{ $t('settings.plugins.commands') }}</span>
                  <ul class="command-list">
                    <li v-for="feature in plugin.features" :key="feature.code" class="command-item">
                      <div class="command-info">
                        <span class="command-title">{{ feature.cmds.find((c: any) => typeof c === 'string') || feature.code }}</span>
                        <span class="command-subtitle">{{ feature.explain }}</span>
                      </div>
                      <kbd v-if="shortcutBindings.find(b => b.pluginId === plugin.id && b.commandName === feature.code)?.shortcut" class="command-shortcut">
                        {{ formatShortcut(shortcutBindings.find(b => b.pluginId === plugin.id && b.commandName === feature.code)?.shortcut || '') }}
                      </kbd>
                      <span v-else class="no-shortcut">{{ $t('settings.shortcuts.notSet') }}</span>
                    </li>
                  </ul>
                </div>
              </div>
            </li>
          </ul>

          <!-- 安装第三方插件区域 -->
          <div class="install-zone" :class="{ 'drag-over': isDragOver }">
            <button class="install-btn" :disabled="isInstalling" @click="handleInstallPlugin">
              <FolderPlus :size="16" />
              {{ isInstalling ? $t('settings.install.installing') : $t('settings.install.title') }}
            </button>
            <span class="install-hint">{{ $t('settings.install.hint') }}</span>
            <p v-if="installMessage" class="install-message">{{ installMessage }}</p>
          </div>
        </section>

        <!-- ═══════════ 插件市场 ═══════════ -->
        <section v-if="activeSection === 'market'" class="settings-section">
          <!-- 插件详情页 -->
          <template v-if="detailPlugin">
            <div class="section-header">
              <button class="detail-back-btn" @click="closePluginDetail">
                <ArrowLeft :size="16" />
              </button>
              <div>
                <h2 class="section-title">{{ detailPlugin.name }}</h2>
                <p class="section-desc">{{ $t('settings.market.detail') }}</p>
              </div>
            </div>

            <div class="detail-body">
              <div class="detail-hero">
                <div class="detail-icon-wrap">
                  <component :is="getPluginIcon(detailPlugin.icon || 'puzzle')" :size="36" />
                </div>
                <div class="detail-info">
                  <h3 class="detail-name">{{ detailPlugin.name }}</h3>
                  <p class="detail-version">v{{ detailPlugin.version }} · {{ detailPlugin.author }}</p>
                  <div class="detail-tags">
                    <span v-if="detailPlugin.builtin" class="market-tag builtin">{{ $t('settings.plugins.builtin') }}</span>
                    <span v-else class="market-tag third-party">{{ $t('settings.plugins.thirdParty') }}</span>
                    <span v-if="detailPlugin.installed && detailPlugin.enabled" class="market-tag installed">{{ $t('common.installed') }}</span>
                    <span v-else-if="!detailPlugin.installed" class="market-tag">{{ $t('settings.market.notInstalled') }}</span>
                  </div>
                </div>
                <div class="detail-action">
                  <button
                    v-if="detailPlugin.installed && detailPlugin.enabled"
                    class="market-installed-btn"
                    disabled
                  >
                    <CheckCircle2 :size="14" /> {{ $t('common.installed') }}
                  </button>
                  <button
                    v-else
                    class="market-install-btn"
                    @click="handleReinstall(detailPlugin.id)"
                  >
                    <Download :size="14" /> {{ $t('common.install') }}
                  </button>
                </div>
              </div>

              <p class="detail-desc">{{ detailPlugin.description }}</p>

              <!-- 命令列表 -->
              <div class="detail-section">
                <h4 class="detail-section-title">{{ $t('settings.market.commands') }}</h4>
                <p class="detail-section-hint">{{ $t('settings.market.commandsHint') }}</p>
                <div class="detail-commands">
                  <div v-for="feature in detailPlugin.features" :key="feature.code" class="detail-cmd-item">
                    <div class="cmd-header">
                      <span class="cmd-title">{{ feature.cmds.find((c: any) => typeof c === 'string') || feature.code }}</span>
                      <span v-if="feature.explain" class="cmd-subtitle">{{ feature.explain }}</span>
                    </div>
                    <div v-if="feature.cmds.filter((c: any) => typeof c === 'string').length" class="cmd-keywords">
                      <span class="keyword-label">{{ $t('webLauncher.keyword') }}：</span>
                      <span v-for="kw in feature.cmds.filter((c: any) => typeof c === 'string')" :key="String(kw)" class="keyword-tag">{{ kw }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 权限 -->
              <div v-if="detailPlugin.permissions?.length" class="detail-section">
                <h4 class="detail-section-title">{{ $t('settings.market.requiredPermissions') }}</h4>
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
                <h2 class="section-title">{{ $t('settings.market.title') }}</h2>
                <p class="section-desc">{{ $t('settings.market.desc') }}</p>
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
                />
              </div>
            </div>

            <div class="market-categories">
              <button
                v-for="cat in pluginCategories"
                :key="cat.key"
                :class="['market-cat-btn', { active: marketCategory === cat.key }]"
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
              <div
                v-for="plugin in marketPlugins"
                :key="plugin.id"
                class="market-card"
                @click="openPluginDetail(plugin)"
              >
                <div class="market-card-header">
                  <div class="market-card-icon">
                    <component :is="getPluginIcon(plugin.icon || 'puzzle')" :size="22" />
                  </div>
                  <div class="market-card-meta">
                    <span class="market-card-name">{{ plugin.name }}</span>
                    <span class="market-card-version">v{{ plugin.version }} · {{ plugin.author }}</span>
                  </div>
                </div>
                <p class="market-card-desc">{{ plugin.description }}</p>
                <div class="market-card-footer">
                  <div class="market-card-tags">
                    <span v-if="plugin.builtin" class="market-tag builtin">{{ $t('settings.plugins.builtin') }}</span>
                    <span v-else class="market-tag third-party">{{ $t('settings.plugins.thirdParty') }}</span>
                  </div>
                  <button
                    v-if="plugin.installed && plugin.enabled"
                    class="market-installed-btn"
                    disabled
                    @click.stop
                  >
                    <CheckCircle2 :size="13" /> {{ $t('common.installed') }}
                  </button>
                  <button
                    v-else
                    class="market-install-btn"
                    @click.stop="handleReinstall(plugin.id)"
                  >
                    <Download :size="13" /> {{ $t('common.install') }}
                  </button>
                </div>
              </div>
            </div>
          </template>
        </section>

        <!-- ═══════════ 关于 ═══════════ -->
        <section v-if="activeSection === 'about'" class="settings-section">
          <div class="section-header">
            <Info :size="20" class="section-header-icon" />
            <div>
              <h2 class="section-title">{{ $t('settings.about.title') }}</h2>
              <p class="section-desc">{{ $t('settings.about.desc') }}</p>
            </div>
          </div>

          <div class="about-card">
            <img class="about-logo" src="/fasty-logo.png" alt="Fasty" draggable="false" />
            <div class="about-info">
              <h3 class="about-name">Fasty</h3>
              <p class="about-version">{{ $t('common.version') }} 0.1.0</p>
              <p class="about-desc">{{ $t('settings.about.intro') }}</p>
            </div>
          </div>

          <div class="setting-group">
            <div class="about-row">
              <span class="detail-label">{{ $t('common.author') }}</span>
              <span class="detail-value">ixxxxoooo</span>
            </div>
            <div class="about-row">
              <span class="detail-label">{{ $t('settings.about.license') }}</span>
              <span class="detail-value">MIT</span>
            </div>
          </div>
        </section>

      </main>
    </div>

    <!-- 自定义服务商添加/编辑弹窗 -->
    <div v-if="showCustomModal" class="custom-modal-overlay" @click.self="showCustomModal = false">
      <div class="custom-modal-card">
        <div class="custom-modal-header">
          <h3 class="custom-modal-title">
            {{ editingProvider ? $t('settings.ai.editCustomProvider') : $t('settings.ai.addCustomProvider') }}
          </h3>
          <button class="icon-btn-ghost" @click="showCustomModal = false">
            <X :size="16" />
          </button>
        </div>

        <div class="custom-modal-body">
          <div class="modal-field">
            <label class="modal-label">{{ $t('settings.ai.providerName') }} <span class="required">*</span></label>
            <input
              v-model="providerForm.name"
              type="text"
              class="setting-input"
              :placeholder="$t('settings.ai.providerNamePlaceholder')"
            />
          </div>

          <div class="modal-field">
            <label class="modal-label">{{ $t('settings.ai.providerBaseUrl') }} <span class="required">*</span></label>
            <input
              v-model="providerForm.baseUrl"
              type="text"
              class="setting-input"
              placeholder="https://api.example.com/v1"
            />
          </div>

          <div class="modal-field">
            <label class="modal-label">{{ $t('settings.ai.providerApiKey') }}</label>
            <input
              v-model="providerForm.apiKey"
              type="password"
              class="setting-input"
              :placeholder="$t('settings.ai.apiKeyPlaceholder')"
            />
          </div>

          <div class="modal-field">
            <label class="modal-label">{{ $t('settings.ai.providerDefaultModel') }}</label>
            <input
              v-model="providerForm.defaultModel"
              type="text"
              class="setting-input"
              placeholder="如 deepseek-ai/DeepSeek-V3"
            />
          </div>

          <div class="modal-field">
            <label class="modal-label">{{ $t('settings.ai.providerModels') }}</label>
            <textarea
              v-model="providerForm.modelsText"
              class="setting-textarea"
              rows="3"
              :placeholder="$t('settings.ai.providerModelsPlaceholder')"
            />
          </div>
        </div>

        <div class="custom-modal-footer">
          <button class="btn-secondary btn-sm" @click="showCustomModal = false">
            {{ $t('common.cancel') }}
          </button>
          <button
            class="btn-primary btn-sm"
            :disabled="!providerForm.name.trim() || !providerForm.baseUrl.trim()"
            @click="saveCustomProviderForm"
          >
            {{ $t('common.save') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* ─── 顶栏 ─── */
.settings-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}

.settings-header button {
  -webkit-app-region: no-drag;
}

.back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-accent);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s;
  -webkit-app-region: no-drag;
}
.back-btn:hover { background: var(--color-bg-tertiary); }

.settings-title {
  font-size: 14px;
  font-weight: 600;
  user-select: none;
  flex: 1;
}

.detach-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s;
  flex-shrink: 0;
  -webkit-app-region: no-drag;
}
.detach-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-accent);
}
.detach-btn.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}
.detach-btn.close-btn:hover {
  color: var(--color-error) !important;
  background: color-mix(in srgb, var(--color-error) 12%, transparent) !important;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  margin-left: auto;
  -webkit-app-region: no-drag;
}

.a11y-hint {
  margin: 0 0 8px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--color-warning, #e6a23c) 35%, var(--color-border));
  background: color-mix(in srgb, var(--color-warning, #e6a23c) 8%, var(--color-bg-primary));
}
.a11y-hint-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0 0 6px;
}
.a11y-path {
  display: block;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-accent);
  word-break: break-all;
  margin-bottom: 6px;
}
.a11y-hint-body {
  font-size: 11px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  margin: 0;
  white-space: pre-wrap;
}

/* ─── 布局 ─── */
.settings-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

/* ─── 左侧导航 ─── */
.settings-nav {
  width: 160px;
  padding: 12px 8px;
  border-right: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex-shrink: 0;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition: all 0.1s;
}
.nav-item:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.nav-item.active {
  background: var(--color-accent);
  color: #ffffff;
}

.nav-icon { flex-shrink: 0; }

/* ─── 右侧内容 ─── */
.settings-content {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
}

.settings-section {
  max-width: 600px;
}

/* ─── Section Header ─── */
.section-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 20px;
}
.section-header-icon {
  margin-top: 2px;
  color: var(--color-accent);
  flex-shrink: 0;
}
.section-title {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.3;
}
.section-desc {
  font-size: 13px;
  color: var(--color-text-tertiary);
  margin-top: 2px;
}

/* ─── Setting Group ─── */
.setting-group {
  margin-bottom: 24px;
}
.group-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--color-border-light);
}

/* ─── Setting Row ─── */
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 0;
  gap: 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border-light) 50%, transparent);
}
.setting-row:last-child { border-bottom: none; }

.setting-info {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}
.setting-row-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.setting-label {
  font-size: 14px;
  font-weight: 500;
}
.setting-desc {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.setting-select {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  min-width: 120px;
  cursor: pointer;
}

/* ─── Toggle 开关 ─── */
.toggle {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  cursor: pointer;
  flex-shrink: 0;
}
.toggle input { opacity: 0; width: 0; height: 0; }
.toggle-slider {
  position: absolute;
  inset: 0;
  background: var(--color-bg-tertiary);
  border-radius: 12px;
  transition: background 0.2s;
}
.toggle-slider::before {
  content: '';
  position: absolute;
  width: 20px;
  height: 20px;
  left: 2px;
  bottom: 2px;
  background: #ffffff;
  border-radius: 50%;
  transition: transform 0.2s;
  box-shadow: var(--shadow-sm);
}
.toggle input:checked + .toggle-slider {
  background: var(--color-accent);
}
.toggle input:checked + .toggle-slider::before {
  transform: translateX(20px);
}

/* ─── 主题选择器 ─── */
.theme-picker {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.theme-option {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 2px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  cursor: pointer;
  text-align: center;
  transition: all 0.15s;
}
.theme-option:hover {
  border-color: var(--color-accent);
}
.theme-option.active {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}
.theme-label {
  font-size: 13px;
  font-weight: 600;
}
.theme-desc {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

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
.ref-icon { color: var(--color-text-tertiary); flex-shrink: 0; }
.ref-plugin { color: var(--color-text-secondary); }
.ref-arrow { color: var(--color-text-tertiary); font-size: 10px; }
.ref-title { color: var(--color-text-primary); font-weight: 500; }
.ref-keywords { color: var(--color-text-tertiary); font-size: 11px; }

.empty-hint {
  font-size: 13px;
  color: var(--color-text-tertiary);
  padding: 12px 0;
}

/* ─── 插件安装区 ─── */
.install-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px;
  margin-top: 16px;
  margin-bottom: 16px;
  border: 2px dashed var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  transition: all 0.15s;
}
.install-zone.drag-over {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-secondary));
}

.install-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 20px;
  border: none;
  background: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s;
}
.install-btn:hover:not(:disabled) { filter: brightness(1.1); }
.install-btn:disabled { opacity: 0.6; cursor: not-allowed; }

.install-hint {
  font-size: 12px;
  color: var(--color-text-tertiary);
}
.install-message {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-top: 4px;
}

/* ─── 插件列表 ─── */
.plugin-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plugin-item {
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
  transition: border-color 0.1s;
}
.plugin-item:hover { border-color: var(--color-border); }

.plugin-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  cursor: pointer;
  transition: background 0.1s;
}
.plugin-header:hover { background: var(--color-bg-secondary); }

.plugin-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  color: var(--color-accent);
  flex-shrink: 0;
}

.plugin-info {
  flex: 1;
  min-width: 0;
}

.plugin-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.plugin-name {
  font-size: 14px;
  font-weight: 500;
}
.plugin-version {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.plugin-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  font-weight: 500;
}
.plugin-badge.builtin {
  background: color-mix(in srgb, var(--color-accent) 15%, var(--color-bg-primary));
  color: var(--color-accent);
}
.plugin-badge.third-party {
  background: color-mix(in srgb, #f59e0b 15%, var(--color-bg-primary));
  color: #b45309;
}

.plugin-desc {
  font-size: 12px;
  color: var(--color-text-tertiary);
  margin-top: 2px;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.reinstall-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border: 1px solid var(--color-accent);
  background: transparent;
  color: var(--color-accent);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s;
}
.reinstall-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}

.expand-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

/* ─── 插件详情 ─── */
.plugin-detail {
  padding: 14px 16px 16px 64px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
  margin-bottom: 12px;
}
.detail-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.detail-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.detail-value {
  font-size: 13px;
  color: var(--color-text-primary);
}

.detail-section-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
  margin-bottom: 6px;
  display: block;
}

.commands-section { margin-top: 8px; }

.command-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.command-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--color-bg-primary);
  border-radius: var(--radius-md);
}
.command-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.command-title {
  font-size: 13px;
  font-weight: 500;
}
.command-subtitle {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.command-shortcut {
  padding: 3px 8px;
  font-size: 11px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
}
.no-shortcut {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

/* ─── 关于页 ─── */
.about-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  margin-bottom: 20px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
}
.about-logo {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-md);
  object-fit: contain;
  flex-shrink: 0;
}
.about-info { flex: 1; }
.about-name {
  font-size: 18px;
  font-weight: 600;
}
.about-version {
  font-size: 13px;
  color: var(--color-text-tertiary);
  margin-top: 2px;
}
.about-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-top: 6px;
}

.about-row {
  display: flex;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border-light) 50%, transparent);
  font-size: 13px;
}
.about-row:last-child { border-bottom: none; }

/* ─── 卸载按钮 ─── */
.uninstall-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.1s;
}
.uninstall-btn:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 8%, transparent);
}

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
.market-search-icon { color: var(--color-text-tertiary); flex-shrink: 0; }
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
.market-card-tags { display: flex; gap: 4px; }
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
.market-install-btn:hover { opacity: 0.9; }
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
.detail-back-btn:hover { border-color: var(--color-accent); color: var(--color-accent); }

.detail-body { padding: 4px 0; }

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
.detail-info { flex: 1; min-width: 0; }
.detail-name { font-size: 18px; font-weight: 700; color: var(--color-text-primary); margin: 0; }
.detail-version { font-size: 12px; color: var(--color-text-tertiary); margin: 2px 0 6px; }
.detail-tags { display: flex; gap: 4px; }
.detail-action { flex-shrink: 0; }

.detail-desc {
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-secondary);
  margin-bottom: 20px;
}

.detail-section { margin-bottom: 18px; }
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

/* ─── 超级面板权限状态 ─── */
.permission-status {
  display: flex;
  align-items: center;
  gap: 8px;
}
.permission-granted {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--color-success, #22c55e);
  font-weight: 500;
}
.permission-actions {
  display: flex;
  gap: 6px;
}
.permission-btn {
  padding: 5px 12px;
  border: none;
  background: var(--color-accent);
  color: #fff;
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: opacity 0.1s;
}
.permission-btn:hover { opacity: 0.9; }
.permission-btn-secondary {
  padding: 5px 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s;
}
.permission-btn-secondary:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* ─── AI 配置 ─── */
.setting-input {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  min-width: 180px;
  outline: none;
  transition: border-color 0.15s;
}
.setting-input:focus {
  border-color: var(--color-accent);
}
.setting-input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.setting-input-narrow {
  min-width: 100px;
  max-width: 120px;
}
.temp-control {
  display: flex;
  align-items: center;
  gap: 8px;
}
.temp-slider {
  width: 120px;
  accent-color: var(--color-accent);
}
.temp-value {
  font-size: 13px;
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
  min-width: 28px;
  text-align: center;
}

/* ─── 超级面板设置专属样式 ─── */
.sp-settings-tip {
  margin-top: 12px;
  padding: 8px 12px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.group-header-with-action {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.sp-tool-sort-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.sp-tool-sort-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  transition: all 0.1s;
}

.sp-tool-sort-item:hover {
  border-color: var(--color-accent);
}

.sp-tool-sort-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sp-tool-sort-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  background: var(--color-bg-secondary);
  border-radius: 50%;
  font-size: 11px;
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.sp-tool-sort-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: var(--color-bg-secondary);
  color: var(--color-accent);
}

.sp-tool-sort-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
}

.sp-tool-sort-id {
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  padding: 1px 6px;
  border-radius: 4px;
}

.sp-tool-sort-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sp-sort-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.1s;
}

.sp-sort-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
  color: var(--color-accent);
  background: var(--color-bg-primary);
}

.sp-sort-btn.danger:hover:not(:disabled) {
  border-color: var(--color-danger, #ef4444);
  color: var(--color-danger, #ef4444);
}

.sp-sort-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.sp-add-tool-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 6px;
}

.sp-tool-select {
  flex: 1;
  padding: 7px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  outline: none;
  cursor: pointer;
}

.sp-tool-select:focus {
  border-color: var(--color-accent);
}

.sp-add-tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border: none;
  background: var(--color-accent);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: opacity 0.1s;
}

.sp-add-tool-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.sp-add-tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sp-all-added-hint {
  font-size: 12px;
  color: var(--color-text-tertiary);
  padding: 6px 0;
  font-style: italic;
}

/* ─── AI 服务商与模型管理增强 ─── */
.ai-provider-action-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.custom-provider-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.custom-providers-container {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
  margin-bottom: 8px;
  padding: 8px 10px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
}

.custom-provider-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border-light);
  transition: all 0.15s;
}

.custom-provider-item.active {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-primary));
}

.cp-left {
  flex: 1;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cp-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cp-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.cp-badge-active {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 10px;
  background: var(--color-accent);
  color: #fff;
  font-weight: 500;
}

.cp-url {
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-family: monospace;
}

.cp-meta {
  font-size: 11px;
  color: var(--color-text-secondary);
}

.cp-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-btn-ghost {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.12s;
}

.icon-btn-ghost:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.icon-btn-ghost.danger:hover {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
}

/* API Key 输入框容器（带明文查看切换按钮） */
.api-key-input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  max-width: 380px;
}

.api-key-input {
  width: 100%;
  padding-right: 32px !important;
}

.api-key-toggle-btn {
  position: absolute;
  right: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: color 0.15s ease;
}

.api-key-toggle-btn:hover {
  color: var(--color-text-primary);
}

/* 官方端点轻量提示 */
.official-endpoint-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  font-size: 11.5px;
  color: var(--color-text-tertiary);
  background: color-mix(in srgb, var(--color-bg-secondary) 80%, transparent);
  border-radius: var(--radius-sm);
  margin-top: -4px;
}

.official-endpoint-hint code {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  color: var(--color-accent);
}

.official-endpoint-hint .hint-icon {
  color: var(--color-success);
  flex-shrink: 0;
}

/* 模型手写与快捷标签 */
.model-setting-row {
  align-items: flex-start !important;
}

.model-control-area {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  max-width: 380px;
}

.model-input-group {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.model-input-text {
  flex: 1;
}

.fetch-icon-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.model-tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.model-tag-chip {
  padding: 2px 7px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.12s ease;
  line-height: 1.3;
}

.model-tag-chip:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
}

.model-tag-chip.active {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: #ffffff;
}

/* 通用轻量图标按钮 */
.icon-btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.icon-btn-secondary:hover:not(:disabled) {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  border-color: var(--color-text-tertiary);
}

.icon-btn-secondary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.fetch-model-feedback {
  font-size: 11px;
  color: var(--color-accent);
  margin-top: -4px;
  padding-left: 28px;
}

.spin-anim {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 自定义服务商弹窗 */
.custom-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.custom-modal-card {
  width: 100%;
  max-width: 460px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: modal-enter 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes modal-enter {
  from { transform: scale(0.96); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

.custom-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--color-border-light);
}

.custom-modal-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0;
}

.custom-modal-body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 65vh;
  overflow-y: auto;
}

.modal-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.modal-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.modal-label .required {
  color: var(--color-error);
}

.setting-textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-size: 12px;
  line-height: 1.5;
  outline: none;
  resize: vertical;
  font-family: inherit;
  box-sizing: border-box;
}

.setting-textarea:focus {
  border-color: var(--color-accent);
}

.custom-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}
</style>
