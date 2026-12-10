// @author ixxxxoooo
// 剪贴板历史 — 预览高亮工具：内容类型识别（用于语法高亮）与搜索关键字切分

/** 可语法高亮的语言（与宿主 CodeEditor 支持的 language 对应） */
export type CodeLanguage = 'json' | 'html' | 'xml' | 'css' | 'sql' | 'javascript' | 'python' | 'java' | 'rust' | 'cpp';

/** 超过该长度不做类型识别与语法高亮，避免大文本卡顿 */
export const HIGHLIGHT_MAX_LENGTH = 50_000;
/** 内容少于该长度不识别为代码 */
const MIN_CODE_LENGTH = 6;

/** 语言展示名（技术名词，不随界面语言变化） */
export const CODE_LANGUAGE_LABEL: Record<CodeLanguage, string> = {
  json: 'JSON',
  html: 'HTML',
  xml: 'XML',
  css: 'CSS',
  sql: 'SQL',
  javascript: 'JavaScript',
  python: 'Python',
  java: 'Java',
  rust: 'Rust',
  cpp: 'C/C++',
};

function isJson(text: string): boolean {
  if (!/^[{[]/.test(text) || !/[}\]]$/.test(text))
    return false;
  try {
    JSON.parse(text);
    return true;
  }
  catch {
    // JSON.parse 失败即不是 JSON，属于预期的探测分支
    return false;
  }
}

/** 识别规则：按「特征强、误判低」的顺序排列，命中即返回 */
const LANGUAGE_RULES: Array<{ lang: CodeLanguage, test: (text: string) => boolean }> = [
  {
    lang: 'html',
    test: t =>
      /^<(?:!doctype|html|head|body|div|span|p|a|ul|ol|li|table|section|script|style|svg|img|h[1-6])\b[\s\S]*>$/i.test(
        t,
      ),
  },
  { lang: 'xml', test: t => /^<\?xml\b/i.test(t) || /^<([\w:-]+)[\s>][\s\S]*<\/\1>$/.test(t) },
  {
    lang: 'sql',
    test: t =>
      /^(?:select\s[\s\S]+\sfrom|insert\s+into|update\s+\S+\s+set|delete\s+from|create\s+(?:table|index|view|database)|alter\s+table|drop\s+table|with\s+\w+\s+as\s*\()/i.test(
        t,
      ),
  },
  { lang: 'rust', test: t => /\bfn\s+\w+\s*[(<]|\blet\s+mut\b|\bimpl\b[^\n{]*\{|^use\s+\w+(?:::\w+)+/m.test(t) },
  { lang: 'cpp', test: t => /#include\s*[<"]|\bstd::\w+|\bint\s+main\s*\(/.test(t) },
  {
    lang: 'java',
    test: t => /\bpublic\s+(?:static\s+|final\s+)*(?:class|void|interface)\b|System\.out\.print/.test(t),
  },
  {
    lang: 'python',
    test: t =>
      /^(?:def\s+\w+\s*\(.*\)\s*:|class\s+\w.*:|from\s+\S+\s+import\s|import\s+\w+$|if\s+__name__\s*==)/m.test(t),
  },
  {
    lang: 'css',
    test: t =>
      /^\s*(?:@[\w-][^{]*|[.#]?[\w-][\w\s,.#>:+~*[\]="'-]*)\{\s*[\w-]+\s*:[^}]*\}/m.test(t) && !/\bfunction\b/.test(t),
  },
  {
    lang: 'javascript',
    test: t =>
      /\b(?:const|let|var)\s+[\w{[]|=>|\bfunction\s*(?:\w+\s*)?\(|\bimport\s[\s\S]+\sfrom\s|\bexport\s+(?:default|const|function|class)|console\.\w+\(|\binterface\s+\w+\s*\{|\bawait\s/.test(
        t,
      ) && /[;{}()]/.test(t),
  },
];

/**
 * 识别文本是否为某种代码并返回语言；普通文本、过短或过长内容返回 null
 *
 * 仅做轻量启发式判断，宁可漏判（按纯文本展示）也不误判。
 */
export function detectCodeLanguage(raw: string): CodeLanguage | null {
  const text = raw.trim();
  if (text.length < MIN_CODE_LENGTH || text.length > HIGHLIGHT_MAX_LENGTH)
    return null;
  if (isJson(text))
    return 'json';
  for (const rule of LANGUAGE_RULES) {
    if (rule.test(text))
      return rule.lang;
  }
  return null;
}

/** 一段文本及其是否为搜索命中 */
export interface TextSegment {
  text: string
  hit: boolean
  /** 片段在原文中的起始偏移，可作为稳定 key */
  start: number
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 把搜索词按空白拆成去重的关键字（忽略空串） */
export function parseQueryTerms(query: string): string[] {
  return [...new Set(query.trim().split(/\s+/).filter(Boolean))];
}

/**
 * 按搜索关键字把文本切成「命中 / 非命中」片段（不区分大小写，多关键字取并集）
 *
 * 不产出 HTML，调用方用 `<mark>` 渲染，避免 v-html 注入风险。
 */
export function splitByQuery(text: string, query: string): TextSegment[] {
  const terms = parseQueryTerms(query);
  if (!text || terms.length === 0)
    return [{ text, hit: false, start: 0 }];
  // 长词优先，避免短词先匹配把长词截断
  const pattern = new RegExp(
    `(${terms
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|')})`,
    'gi',
  );
  const segments: TextSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const index = m.index ?? 0;
    if (index > last)
      segments.push({ text: text.slice(last, index), hit: false, start: last });
    segments.push({ text: m[0], hit: true, start: index });
    last = index + m[0].length;
  }
  if (last < text.length)
    segments.push({ text: text.slice(last), hit: false, start: last });
  return segments.length > 0 ? segments : [{ text, hit: false, start: 0 }];
}
