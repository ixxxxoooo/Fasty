// @author ixxxxoooo
// 系统控制命令元数据（与 plugin.json features 对齐，不含 open）

export interface SystemControlCommandDef {
  code: string
  /** i18n key：systemControl.<code> */
  titleKey: string
  /** 主关键词提示 */
  keyword: string
  /** 是否需要 Finder / System Events 自动化 */
  needsAutomation: boolean
  /** 视觉色调（对应设计 Token） */
  tone: 'accent' | 'success' | 'warning' | 'error'
  /** 是否会立即影响系统，执行前需二次确认 */
  dangerous: boolean
}

export const SYSTEM_CONTROL_COMMANDS: SystemControlCommandDef[] = [
  {
    code: 'screensaver',
    titleKey: 'systemControl.screensaver',
    keyword: 'screensaver',
    needsAutomation: false,
    tone: 'accent',
    dangerous: false,
  },
  {
    code: 'trash',
    titleKey: 'systemControl.trash',
    keyword: 'trash',
    needsAutomation: false,
    tone: 'success',
    dangerous: false,
  },
  {
    code: 'emptytrash',
    titleKey: 'systemControl.emptytrash',
    keyword: 'emptytrash',
    needsAutomation: false,
    tone: 'warning',
    dangerous: true,
  },
  {
    code: 'logout',
    titleKey: 'systemControl.logout',
    keyword: 'logout',
    needsAutomation: true,
    tone: 'warning',
    dangerous: true,
  },
  {
    code: 'sleep',
    titleKey: 'systemControl.sleep',
    keyword: 'sleep',
    needsAutomation: false,
    tone: 'accent',
    dangerous: false,
  },
  {
    code: 'sleepdisplays',
    titleKey: 'systemControl.sleepdisplays',
    keyword: 'sleepdisplays',
    needsAutomation: false,
    tone: 'accent',
    dangerous: false,
  },
  {
    code: 'lock',
    titleKey: 'systemControl.lock',
    keyword: 'lock',
    needsAutomation: false,
    tone: 'success',
    dangerous: false,
  },
  {
    code: 'restart',
    titleKey: 'systemControl.restart',
    keyword: 'restart',
    needsAutomation: true,
    tone: 'warning',
    dangerous: true,
  },
  {
    code: 'shutdown',
    titleKey: 'systemControl.shutdown',
    keyword: 'shutdown',
    needsAutomation: true,
    tone: 'error',
    dangerous: true,
  },
  {
    code: 'ejectall',
    titleKey: 'systemControl.ejectall',
    keyword: 'ejectall',
    needsAutomation: false,
    tone: 'success',
    dangerous: false,
  },
];
