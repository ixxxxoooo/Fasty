// @author ixxxxoooo
// 更新状态 → 界面文案键 / 主按钮动作 的纯函数映射

import type { UpdateState } from '@/services/tauri';

/** 主按钮动作 */
export type UpdateAction = 'check' | 'download' | 'apply' | 'none';

export interface UpdateStatusView {
  /** 状态文案 i18n 键 */
  messageKey: string
  /** 文案占位参数 */
  params: Record<string, string | number>
  /** 主按钮 i18n 键 */
  buttonKey: string
  /** 点击主按钮要执行的动作；`none` 表示按钮禁用 */
  action: UpdateAction
  /** 是否为错误态（高亮文案） */
  isError: boolean
}

/** 出错阶段 → 文案键 */
const ERROR_KEYS: Record<string, string> = {
  check: 'settings.about.errCheck',
  download: 'settings.about.errDownload',
  verify: 'settings.about.errVerify',
  unpack: 'settings.about.errUnpack',
  install: 'settings.about.errInstall',
};

/** 把更新状态翻译成界面展示所需的文案键与按钮 */
export function describeUpdate(state: UpdateState): UpdateStatusView {
  const version = state.version ?? '';
  const base = { params: { version, percent: state.percent }, isError: false };
  switch (state.phase) {
    case 'checking':
      return { ...base, messageKey: 'settings.about.checking', buttonKey: 'settings.about.checkNow', action: 'none' };
    case 'latest':
      return { ...base, messageKey: 'settings.about.upToDate', buttonKey: 'settings.about.checkNow', action: 'check' };
    case 'found':
      return {
        ...base,
        messageKey: 'settings.about.found',
        buttonKey: 'settings.about.downloadInstall',
        action: 'download',
      };
    case 'downloading':
      return {
        ...base,
        messageKey: 'settings.about.downloading',
        buttonKey: 'settings.about.downloadInstall',
        action: 'none',
      };
    case 'verifying':
      return {
        ...base,
        messageKey: 'settings.about.verifying',
        buttonKey: 'settings.about.downloadInstall',
        action: 'none',
      };
    case 'unpacking':
      return {
        ...base,
        messageKey: 'settings.about.unpacking',
        buttonKey: 'settings.about.downloadInstall',
        action: 'none',
      };
    case 'ready':
      return {
        ...base,
        messageKey: 'settings.about.ready',
        buttonKey: 'settings.about.restartUpdate',
        action: 'apply',
      };
    case 'error':
      return {
        ...base,
        messageKey: ERROR_KEYS[state.error_stage ?? 'check'] ?? ERROR_KEYS.check,
        buttonKey: 'settings.about.retry',
        action: 'check',
        isError: true,
      };
    default:
      return { ...base, messageKey: 'settings.about.idle', buttonKey: 'settings.about.checkNow', action: 'check' };
  }
}

/** 把分号分隔的更新说明拆成要点列表 */
export function splitNotes(notes: string | null): string[] {
  return (notes ?? '')
    .split(/[;；\n]/)
    .map(s => s.trim())
    .filter(Boolean);
}
