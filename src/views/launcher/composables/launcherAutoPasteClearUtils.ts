// @author ixxxxoooo
// Launcher 自动粘贴 / 自动清空搜索框 — 纯函数（便于单测）

/** 关闭标记 */
export const AUTO_BEHAVIOR_OFF = 'off';

/**
 * 解析自动粘贴时间窗口（毫秒）
 * @returns 有效正整数毫秒；关闭或非法返回 null
 */
export function parseAutoPasteWindowMs(value: string): number | null {
  if (!value || value === AUTO_BEHAVIOR_OFF)
    return null;
  const ms = Number.parseInt(value, 10);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * 解析自动清空延迟（毫秒）
 * @returns 0 表示立即清空；关闭或非法返回 null
 */
export function parseAutoClearDelayMs(value: string): number | null {
  if (!value || value === AUTO_BEHAVIOR_OFF)
    return null;
  const ms = Number.parseInt(value, 10);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/**
 * 解析剪贴板 created_at 为时间戳（毫秒）
 * 兼容 ISO 8601 与 SQLite `YYYY-MM-DD HH:mm:ss`
 */
export function parseClipboardCreatedAtMs(dateStr: string): number | null {
  if (!dateStr)
    return null;
  let s = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    s = `${s.replace(' ', 'T')}Z`;
  }
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
    s = `${s}Z`;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

export interface AutoPasteClipboardCandidate {
  content: string
  content_type: string
  created_at: string
}

/**
 * 判断是否应自动粘贴，返回待写入搜索框的文本；不满足条件返回 null
 */
export function resolveAutoPasteText(
  entry: AutoPasteClipboardCandidate | null | undefined,
  windowMs: number,
  nowMs: number = Date.now(),
): string | null {
  if (!entry || entry.content_type !== 'text')
    return null;
  const text = entry.content.trim();
  if (!text)
    return null;
  const createdMs = parseClipboardCreatedAtMs(entry.created_at);
  if (createdMs === null)
    return null;
  const age = nowMs - createdMs;
  if (age < 0 || age > windowMs)
    return null;
  return text;
}
