// @author ixxxxoooo
// 简明英汉词典 — 释义解析工具

import type { WordDefinition } from '@/services/tauri';

/** 结构化释义条目 */
export interface ParsedDefinition {
  pos?: string
  meaning: string
}

/** 词性规范化映射表 */
export const POS_MAP: Record<string, string> = {
  noun: 'n.',
  verb: 'v.',
  adjective: 'adj.',
  adverb: 'adv.',
  preposition: 'prep.',
  conjunction: 'conj.',
  pronoun: 'pron.',
  interjection: 'interj.',
};

/** 判断查询是否为中文反查 */
export function isChineseQuery(query: string): boolean {
  const q = query.trim();
  return q.length > 0 && /[\u4E00-\u9FA5]/.test(q);
}

/** 将原始释义文本拆分为结构化列表 */
export function parseDefinitions(raw: string): ParsedDefinition[] {
  if (!raw)
    return [];

  const lines = raw
    .split(/[\r\n]+/)
    .map(l => l.trim())
    .filter(Boolean);
  const items: ParsedDefinition[] = [];

  for (const line of lines) {
    // 忽略 ▸ 开头的例句行，例句在单独卡片中展示
    if (line.startsWith('▸'))
      continue;

    const firstSpace = line.indexOf(' ');
    if (firstSpace > 0) {
      const firstWord = line.slice(0, firstSpace);
      const rest = line.slice(firstSpace + 1).trim();

      // 匹配缩写词性：n. / v. / adj. 等
      if (/^[a-z]{1,6}\.$/i.test(firstWord)) {
        items.push({ pos: firstWord, meaning: rest });
        continue;
      }

      // 匹配全拼词性：noun / verb / adjective 等
      const lowerWord = firstWord.toLowerCase();
      if (POS_MAP[lowerWord]) {
        items.push({ pos: POS_MAP[lowerWord], meaning: rest });
        continue;
      }
    }

    items.push({ meaning: line });
  }
  return items;
}

/** 从词条中提取独立例句列表 */
export function extractExamples(result: WordDefinition): string[] {
  if (result.examples && result.examples.length > 0)
    return result.examples;

  const raw = result.definition || '';
  const lines = raw.split(/[\r\n]+/).map(l => l.trim());
  const list: string[] = [];
  for (const l of lines) {
    if (l.startsWith('▸')) {
      const cleaned = l.replace(/^▸\s*/, '').trim();
      if (cleaned)
        list.push(cleaned);
    }
  }
  return list;
}

/** 提取释义的首行摘要 */
export function getFirstLineSummary(def: string): string {
  if (!def)
    return '';
  const first = def.split(/[\r\n；;]+/)[0] || '';
  return first.trim();
}

/** 计算词形还原提示（例如输入 went，原形是 go） */
export function computeLemmaTip(input: string, resultWord: string, isChinese: boolean): string | null {
  if (isChinese)
    return null;
  const inputNorm = input.trim().toLowerCase();
  const resNorm = resultWord.trim().toLowerCase();
  if (inputNorm && resNorm && inputNorm !== resNorm)
    return resultWord;
  return null;
}
