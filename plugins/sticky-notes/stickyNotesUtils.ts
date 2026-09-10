// @author ixxxxoooo
import type { StickyNoteItem } from './constants';

export interface StickyNotesRouteQuery {
  blank?: string
  noteId?: string
  color?: string
}

/** 将 vue-router query 值规范为单一字符串 */
export function normalizeQueryParam(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0)
    return value;
  if (Array.isArray(value)) {
    const first = value.find((v): v is string => typeof v === 'string' && v.length > 0);
    return first;
  }
  return undefined;
}

/**
 * 解析新建便签窗口携带的 query。
 * route 与 location.hash 按字段合并（任一源有值即采用），避免「route 只有 noteId」时早退丢掉 hash 里的 blank/color。
 */
export function resolveStickyNotesQuery(
  route: { query?: Record<string, unknown> } | null | undefined,
): StickyNotesRouteQuery {
  const fromRoute: StickyNotesRouteQuery = {
    blank: normalizeQueryParam(route?.query?.blank),
    noteId: normalizeQueryParam(route?.query?.noteId),
    color: normalizeQueryParam(route?.query?.color),
  };

  let fromHash: StickyNotesRouteQuery = {};
  if (typeof window !== 'undefined') {
    const hash = window.location.hash || '';
    const qIndex = hash.indexOf('?');
    if (qIndex >= 0) {
      const params = new URLSearchParams(hash.slice(qIndex + 1));
      fromHash = {
        blank: params.get('blank') || undefined,
        noteId: params.get('noteId') || undefined,
        color: params.get('color') || undefined,
      };
    }
  }

  return {
    blank: fromRoute.blank || fromHash.blank,
    noteId: fromRoute.noteId || fromHash.noteId,
    color: fromRoute.color || fromHash.color,
  };
}

/** 合并多源便签池：同 id 保留 updatedAt 更新的，并优先保留 local 中已有而 pluginData 缺失的新便签 */
export function mergeNotePools(
  ...pools: Array<Record<string, StickyNoteItem> | null | undefined>
): Record<string, StickyNoteItem> {
  const merged: Record<string, StickyNoteItem> = {};
  for (const pool of pools) {
    if (!pool || typeof pool !== 'object')
      continue;
    for (const [id, note] of Object.entries(pool)) {
      if (!note || typeof note !== 'object')
        continue;
      const prev = merged[id];
      if (!prev || (note.updatedAt ?? 0) >= (prev.updatedAt ?? 0))
        merged[id] = note;
    }
  }
  return merged;
}
