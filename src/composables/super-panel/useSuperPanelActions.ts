import type { LucideIcon } from 'lucide-vue-next';
import type { ComputedRef, Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import type { SmartPreview } from '@/services/tauri';
import type { ContentMatchResult } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import {
  Braces,
  Calculator,
  Clock,
  Copy,
  ExternalLink,
  FileCode,
  FolderOpen,
  Globe,
  Mail,
  Palette,
  Phone,
  Scale,
  Search,
  Terminal,
} from 'lucide-vue-next';
// @author ixxxxoooo
// 超级面板操作列表构建 composable
import { computed } from 'vue';

/** 内联微动作执行状态与结果 */
export interface InlineActionResult {
  type: 'translate' | 'summarize' | 'polish' | 'explain' | 'ocr' | 'transform'
  title: string
  content: string
  isLoading: boolean
  error?: string
  showAiConfigBtn?: boolean
  engine?: 'quick' | 'ai'
}

/** 操作项模型 */
export interface ActionItem {
  id: string
  label: string
  icon: LucideIcon
  pluginName?: string
  typeBadge?: string
  shortcutKey?: string
  action: () => void | Promise<void>
}

export interface UseSuperPanelActionsOptions {
  hasContext: ComputedRef<boolean>
  previews: Ref<SmartPreview[]>
  pluginMatches: Ref<ContentMatchResult[]>
  selectedText: Ref<string>
  primaryPreview: ComputedRef<SmartPreview | null>
  inlineAction: Ref<InlineActionResult | null>
  t: ComposerTranslation
  resolvePluginIcon: (pluginId?: string, fallbackIcon?: string) => unknown
  openUrl: (url: string) => void | Promise<void>
  copyToClipboard: (text: string) => void | Promise<void>
  selectPluginMatch: (result: ContentMatchResult) => void | Promise<void>
}

/**
 * 构建上下文模式下的完整可选动作列表
 */
export function useSuperPanelActions(options: UseSuperPanelActionsOptions) {
  const {
    hasContext,
    previews,
    pluginMatches,
    selectedText,
    primaryPreview,
    inlineAction,
    t,
    resolvePluginIcon,
    openUrl,
    copyToClipboard,
    selectPluginMatch,
  } = options;

  const actionList = computed<ActionItem[]>(() => {
    if (!hasContext.value)
      return [];
    const actions: ActionItem[] = [];

    for (const p of previews.value) {
      switch (p.type) {
        case 'Url':
          if (p.url) {
            actions.push({
              id: 'open-url',
              label: t('superPanel.action.openUrl'),
              icon: ExternalLink,
              typeBadge: p.domain || 'URL',
              action: () => openUrl(p.url!),
            });
          }
          break;

        case 'FilePath':
          if (p.path) {
            const filePath = p.path;
            const isDir = !!p.is_dir;
            actions.push({
              id: 'reveal-file',
              label: t('superPanel.action.revealInFinder'),
              icon: FolderOpen,
              typeBadge: p.ext ? `.${p.ext}` : 'Path',
              action: () => invoke('shell_show_in_folder', { path: filePath }),
            });
            actions.push({
              id: 'terminal-file',
              label: t('superPanel.action.openInTerminal'),
              icon: Terminal,
              typeBadge: 'Terminal',
              action: () =>
                invoke('shell_open_in_terminal', {
                  path: isDir ? filePath : filePath.substring(0, filePath.lastIndexOf('/')),
                }),
            });
            actions.push({
              id: 'copy-file-path',
              label: t('superPanel.action.copyPath'),
              icon: Copy,
              typeBadge: 'Path',
              action: () => copyToClipboard(filePath),
            });
          }
          break;

        case 'FinderSelection':
          if (p.paths && p.paths.length > 0) {
            actions.push({
              id: 'terminal-finder',
              label: t('superPanel.action.openInTerminal'),
              icon: Terminal,
              typeBadge: 'Terminal',
              action: () => {
                const first = p.paths![0];
                invoke('shell_open_in_terminal', {
                  path: first.endsWith('/') ? first : first.substring(0, first.lastIndexOf('/')),
                });
              },
            });
            actions.push({
              id: 'copy-finder-paths',
              label: t('superPanel.action.copyPath'),
              icon: Copy,
              typeBadge: `${p.count} ${t('superPanel.preview.lines')}`,
              action: () => copyToClipboard(p.paths!.join('\n')),
            });
          }
          break;

        case 'Base64':
          if (p.decoded) {
            actions.push({
              id: 'decode-base64',
              label: t('superPanel.action.decodeBase64'),
              icon: FileCode,
              typeBadge: 'Base64',
              action: () => {
                inlineAction.value = {
                  type: 'transform',
                  title: t('superPanel.preview.base64'),
                  content: p.decoded!,
                  isLoading: false,
                };
              },
            });
          }
          break;

        case 'Json':
          if (p.formatted) {
            actions.push({
              id: 'preview-json',
              label: t('superPanel.action.previewJson'),
              icon: Braces,
              typeBadge: p.line_count ? `${p.line_count} ${t('superPanel.preview.lines')}` : 'JSON',
              action: () => {
                inlineAction.value = {
                  type: 'transform',
                  title: t('superPanel.preview.json'),
                  content: p.formatted!,
                  isLoading: false,
                };
              },
            });
            actions.push({
              id: 'copy-formatted-json',
              label: t('superPanel.action.copyFormattedJson'),
              icon: Copy,
              typeBadge: 'JSON',
              action: () => copyToClipboard(p.formatted!),
            });
          }
          break;

        case 'UrlEncoded':
          if (p.decoded) {
            actions.push({
              id: 'decode-url',
              label: t('superPanel.action.decodeUrl'),
              icon: Globe,
              typeBadge: 'URL Decode',
              action: () => {
                inlineAction.value = {
                  type: 'transform',
                  title: t('superPanel.preview.urlEncoded'),
                  content: p.decoded!,
                  isLoading: false,
                };
              },
            });
          }
          break;

        case 'MathExpr':
          if (p.result !== undefined) {
            actions.push({
              id: 'copy-math',
              label: t('superPanel.action.copyResult', { result: p.result }),
              icon: Calculator,
              typeBadge: `${p.expr} =`,
              action: () => copyToClipboard(String(p.result)),
            });
          }
          break;

        case 'Color':
          if (p.hex) {
            actions.push({
              id: 'copy-hex',
              label: t('superPanel.action.copyColor', { color: p.hex }),
              icon: Palette,
              typeBadge: p.rgb || 'HEX',
              action: () => copyToClipboard(p.hex!),
            });
          }
          break;

        case 'Timestamp':
          if (p.formatted) {
            actions.push({
              id: 'copy-timestamp',
              label: t('superPanel.action.copyFormatted'),
              icon: Clock,
              typeBadge: p.relative || 'Time',
              action: () => copyToClipboard(p.formatted!),
            });
          }
          break;

        case 'Email':
          if (p.email) {
            actions.push({
              id: 'send-email',
              label: t('superPanel.action.sendEmail'),
              icon: Mail,
              typeBadge: p.domain || 'Email',
              action: () => openUrl(`mailto:${p.email}`),
            });
          }
          break;

        case 'PhoneNumber':
          if (p.formatted) {
            actions.push({
              id: 'copy-phone',
              label: `${t('common.copy', '复制')} ${p.formatted}`,
              icon: Phone,
              typeBadge: 'Phone',
              action: () => copyToClipboard(p.original || p.formatted!),
            });
          }
          break;

        case 'UnitConversion':
          if (p.conversions && p.conversions.length > 0) {
            actions.push({
              id: 'copy-unit-conv',
              label: `${t('common.copy', '复制')} ${p.conversions[0]}`,
              icon: Scale,
              typeBadge: p.from_unit || 'Unit',
              action: () => copyToClipboard(p.conversions![0]),
            });
          }
          break;

        case 'Translation':
          break;
      }
    }

    for (const m of pluginMatches.value) {
      if (primaryPreview.value?.type === 'Translation' && m.plugin_id === 'translator') {
        continue;
      }
      actions.push({
        id: `plugin-${m.plugin_id}:${m.feature_code}`,
        label: m.label,
        icon: resolvePluginIcon(m.plugin_id, m.feature_code) as LucideIcon,
        pluginName: m.plugin_name,
        typeBadge: m.match_type,
        action: () => selectPluginMatch(m),
      });
    }

    if (selectedText.value.trim()) {
      actions.push({
        id: 'copy-text',
        label: t('superPanel.action.copyText'),
        icon: Copy,
        typeBadge: t('superPanel.action.builtIn'),
        action: () => copyToClipboard(selectedText.value),
      });

      actions.push({
        id: 'search-text',
        label: t('superPanel.action.searchText'),
        icon: Search,
        typeBadge: 'Google',
        action: () => openUrl(`https://www.google.com/search?q=${encodeURIComponent(selectedText.value)}`),
      });
    }

    return actions;
  });

  return { actionList };
}
