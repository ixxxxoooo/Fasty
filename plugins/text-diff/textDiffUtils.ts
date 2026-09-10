// @author ixxxxoooo
// 文本对比插件 — 行级 Diff 计算与 CodeMirror 语言扩展映射

import { cpp } from '@codemirror/lang-cpp';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';

/** 行级 Diff 结果 */
export interface DiffLineResult {
  leftDiff: Set<number>
  rightDiff: Set<number>
}

/**
 * 简单行级 Diff 算法 — 返回差异行索引
 * @param a 左侧文本行
 * @param b 右侧文本行
 * @returns 左右各自的差异行号集合
 */
export function computeDiffLines(a: string[], b: string[]): DiffLineResult {
  const leftDiff = new Set<number>();
  const rightDiff = new Set<number>();

  // LCS 动态规划
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array.from({ length: n + 1 }).fill(0) as number[]);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  // 回溯找差异行
  let i = m;
  let j = n;
  const matchedLeft = new Set<number>();
  const matchedRight = new Set<number>();
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      matchedLeft.add(i - 1);
      matchedRight.add(j - 1);
      i--;
      j--;
    }
    else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    }
    else {
      j--;
    }
  }

  for (let k = 0; k < m; k++) {
    if (!matchedLeft.has(k))
      leftDiff.add(k + 1);
  }
  for (let k = 0; k < n; k++) {
    if (!matchedRight.has(k))
      rightDiff.add(k + 1);
  }

  return { leftDiff, rightDiff };
}

/**
 * 获取 CodeMirror 语言扩展
 * @param lang 语言标识
 * @returns 扩展数组
 */
export function getLanguageExtension(lang: string) {
  const map: Record<string, () => ReturnType<typeof json>> = {
    json,
    javascript,
    html,
    css,
    xml,
    markdown,
    python,
    java,
    sql,
    rust,
    cpp,
  };
  return map[lang] ? [map[lang]()] : [];
}
