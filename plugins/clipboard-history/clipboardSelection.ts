// @author ixxxxoooo
// 剪贴板历史 — 列表合并与选中项推导（纯函数，便于单测）

import type { ClipboardEntry } from '@/types';

/** 判断两份列表是否完全一致（id 顺序与会影响展示的字段都相同） */
export function isSameEntryList(a: ClipboardEntry[], b: ClipboardEntry[]): boolean {
  if (a.length !== b.length)
    return false;
  return a.every((x, i) => {
    const y = b[i];
    return (
      x.id === y.id
      && x.created_at === y.created_at
      && x.is_favorited === y.is_favorited
      && x.is_pinned === y.is_pinned
      && x.source_app === y.source_app
      && x.content === y.content
    );
  });
}

/**
 * 后台刷新时合并列表：保持用户正在浏览的顺序稳定，避免条目乱跳
 *
 * - 已存在且位置不变的条目：原地更新字段（收藏、置顶等）
 * - 新条目 / 被重新复制而置顶的条目（`created_at` 变新）：放到最前，保持新的在上
 * - 当前选中项即使被置顶也留在原位，防止选中行「自己跳走」
 * - 已被删除的条目：移除
 *
 * @param current 当前展示的列表
 * @param loaded 服务端返回的最新列表（已按时间倒序）
 * @param selectedId 当前选中的条目 id
 */
export function mergeBackgroundEntries(
  current: ClipboardEntry[],
  loaded: ClipboardEntry[],
  selectedId: number | null,
): ClipboardEntry[] {
  const latest = new Map(loaded.map(e => [e.id, e]));
  const currentById = new Map(current.map(e => [e.id, e]));

  const kept: ClipboardEntry[] = [];
  const bumped = new Set<number>();
  for (const old of current) {
    const next = latest.get(old.id);
    if (!next)
      continue;
    const isBumped = next.created_at !== old.created_at && old.id !== selectedId;
    if (isBumped)
      bumped.add(old.id);
    else kept.push(next);
  }

  // 沿用服务端的时间倒序，保证「新的在上」
  const fresh = loaded.filter(e => !currentById.has(e.id) || bumped.has(e.id));
  return [...fresh, ...kept];
}

/**
 * 推导下一个选中项 id
 *
 * - 原选中项仍在列表中：保持不变
 * - 原选中项已消失（被删除 / 取消收藏）：选中原位置的下一项，到末尾则选最后一项（与 Finder / Maccy 一致）
 * - 列表为空：null
 *
 * @param entries 新列表
 * @param selectedId 原选中 id
 * @param previousIndex 原选中项在旧列表中的下标
 */
export function resolveSelectedId(
  entries: ClipboardEntry[],
  selectedId: number | null,
  previousIndex: number,
): number | null {
  if (entries.length === 0)
    return null;
  if (selectedId !== null && entries.some(e => e.id === selectedId))
    return selectedId;
  return entries[Math.min(Math.max(previousIndex, 0), entries.length - 1)].id;
}
