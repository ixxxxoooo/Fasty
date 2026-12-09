// @author ixxxxoooo
// 文本对比插件 — 行级 LCS 差异、左右对齐行构建、行内差异片段（纯函数，无副作用）

/** LCS 动态规划表的最大格数，超出时放弃精细对齐，整块视为替换，避免卡死主线程 */
export const MAX_LCS_CELLS = 4_000_000;

/** 线性 Diff 的单条记录 */
export interface DiffEntry {
  op: '=' | '-' | '+'
  text: string
}

/** 对齐行类型：未变 / 新增 / 删除 / 修改（左右同位替换） */
export type RowKind = 'same' | 'add' | 'del' | 'mod';

/** 行内差异片段：公共前缀 + 真正变化的中段 + 公共后缀 */
export interface InlineParts {
  pre: string
  mid: string
  post: string
}

/** 左右对齐后的一行 */
export interface SideRow {
  /** 行的稳定标识（构建时自增，整体重算后重新编号） */
  id: number
  kind: RowKind
  left: string | null
  right: string | null
  leftNo: number | null
  rightNo: number | null
  /** 仅 kind === 'mod' 时有值 */
  leftParts: InlineParts | null
  rightParts: InlineParts | null
}

/** 差异统计 */
export interface DiffSummary {
  added: number
  removed: number
  same: number
}

/** 把文本拆为行；空文本视为 0 行 */
export function splitLines(text: string): string[] {
  return text === '' ? [] : text.split('\n');
}

/** 计算中段的 LCS 表（后缀 LCS 长度），按 (n + 1) * (m + 1) 的一维数组存储 */
function buildLcsTable(a: string[], b: string[]): Uint32Array {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j]
        = a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  return table;
}

/** 在已构建的 LCS 表上回溯，生成线性 Diff */
function walkLcs(a: string[], b: string[], out: DiffEntry[]): void {
  const table = buildLcsTable(a, b);
  const width = b.length + 1;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ op: '=', text: a[i] });
      i++;
      j++;
    }
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      out.push({ op: '-', text: a[i++] });
    }
    else {
      out.push({ op: '+', text: b[j++] });
    }
  }
  while (i < a.length) out.push({ op: '-', text: a[i++] });
  while (j < b.length) out.push({ op: '+', text: b[j++] });
}

/**
 * 行级线性 Diff：先剥离公共前后缀，再对中段做 LCS
 * @param a 原文行
 * @param b 新文行
 */
export function lcsDiff(a: string[], b: string[]): DiffEntry[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;

  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);
  const out: DiffEntry[] = a.slice(0, head).map(text => ({ op: '=' as const, text }));

  if ((midA.length + 1) * (midB.length + 1) > MAX_LCS_CELLS) {
    midA.forEach(text => out.push({ op: '-', text }));
    midB.forEach(text => out.push({ op: '+', text }));
  }
  else {
    walkLcs(midA, midB, out);
  }

  a.slice(a.length - tail).forEach(text => out.push({ op: '=', text }));
  return out;
}

/**
 * 行内差异：去掉公共前后缀，仅高亮中间真正变化的片段
 * @returns [左侧片段, 右侧片段]
 */
export function inlineParts(x: string, y: string): [InlineParts, InlineParts] {
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let q = 0;
  while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
  const split = (text: string): InlineParts => ({
    pre: text.slice(0, p),
    mid: text.slice(p, text.length - q),
    post: text.slice(text.length - q),
  });
  return [split(x), split(y)];
}

/** 一个连续变更块内：把删除行与新增行按位置两两配对为 mod，多余的单独成 del / add */
function pairChangeBlock(dels: string[], adds: string[], counters: { id: number, ln: number, rn: number }): SideRow[] {
  const rows: SideRow[] = [];
  const count = Math.max(dels.length, adds.length);
  for (let k = 0; k < count; k++) {
    const left = k < dels.length ? dels[k] : null;
    const right = k < adds.length ? adds[k] : null;
    const kind: RowKind = left !== null && right !== null ? 'mod' : left !== null ? 'del' : 'add';
    const parts = left !== null && right !== null ? inlineParts(left, right) : null;
    rows.push({
      id: counters.id++,
      kind,
      left,
      right,
      leftNo: left !== null ? counters.ln++ : null,
      rightNo: right !== null ? counters.rn++ : null,
      leftParts: parts ? parts[0] : null,
      rightParts: parts ? parts[1] : null,
    });
  }
  return rows;
}

/**
 * 构建左右对齐的行：同一变更块里的删除行与新增行并排对齐
 * @param original 原文
 * @param modified 新文
 */
export function buildSideRows(original: string, modified: string): SideRow[] {
  const entries = lcsDiff(splitLines(original), splitLines(modified));
  const counters = { id: 0, ln: 1, rn: 1 };
  const rows: SideRow[] = [];
  let i = 0;
  while (i < entries.length) {
    if (entries[i].op === '=') {
      const text = entries[i].text;
      rows.push({
        id: counters.id++,
        kind: 'same',
        left: text,
        right: text,
        leftNo: counters.ln++,
        rightNo: counters.rn++,
        leftParts: null,
        rightParts: null,
      });
      i++;
      continue;
    }
    const dels: string[] = [];
    const adds: string[] = [];
    while (i < entries.length && entries[i].op !== '=') {
      (entries[i].op === '-' ? dels : adds).push(entries[i].text);
      i++;
    }
    rows.push(...pairChangeBlock(dels, adds, counters));
  }
  return rows;
}

/** 统计新增 / 删除 / 未变行数（修改行同时计入新增与删除） */
export function summarizeRows(rows: SideRow[]): DiffSummary {
  const summary: DiffSummary = { added: 0, removed: 0, same: 0 };
  for (const row of rows) {
    if (row.kind === 'same')
      summary.same++;
    if (row.kind === 'add' || row.kind === 'mod')
      summary.added++;
    if (row.kind === 'del' || row.kind === 'mod')
      summary.removed++;
  }
  return summary;
}

/** 导出为统一 Diff 文本：未变行前缀两空格，删除 `- `，新增 `+ ` */
export function formatDiffText(rows: SideRow[]): string {
  const lines: string[] = [];
  for (const row of rows) {
    if (row.kind === 'same') {
      lines.push(`  ${row.left}`);
      continue;
    }
    if (row.left !== null)
      lines.push(`- ${row.left}`);
    if (row.right !== null)
      lines.push(`+ ${row.right}`);
  }
  return lines.join('\n');
}
