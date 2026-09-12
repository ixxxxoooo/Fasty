// @author ixxxxoooo
/**
 * plugin-bridge 自动转发到 iframe 的事件名列表
 */
export const FORWARDED_EVENTS = [
  'theme-changed',
  'plugin-enter',
  'plugin-out',
  'plugin-detach',
  'clipboard-change',
  'plugin-redirect',
  'sub-input-change',
  'background-task-tick',
  'notification-click',
  'reminder-fired',
  'plugin-shortcut-triggered',
  'ws-message',
  'sse-event',
  'stream-command',
  'download-progress',
  'speed-test-progress',
  'fasty:window-shown',
  'setting-changed',
  'screenshot-history-updated',
] as const;
