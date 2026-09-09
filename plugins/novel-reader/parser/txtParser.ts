// @author ixxxxoooo
/**
 * 本地 TXT 小说智能正则分章与格式规整引擎
 * 内置常见文本编码检测与解码（UTF-8 / UTF-16LE / UTF-16BE / GBK / GB2312 / GB18030）
 */
import type { Chapter } from '../types';
import { logger } from '@/utils/logger';

/** 解码结果：纯文本 + 实际使用的编码标签（TextDecoder label） */
export interface TxtDecodeResult {
  /** 解码后的文本 */
  text: string
  /** 实际使用的编码标签 */
  encoding: string
}

/**
 * 校验字节流是否为合法 UTF-8 序列（同时排除 overlong 与代理区等非法码点）
 * @param bytes 原始字节流
 */
export function isValidUtf8(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      i++;
      continue;
    }
    let n = 0;
    let min = 0x80;
    if (b >= 0xC2 && b <= 0xDF) {
      n = 1;
      min = 0x80;
    }
    else if (b >= 0xE0 && b <= 0xEF) {
      n = 2;
      min = b === 0xE0 ? 0xA0 : 0x80;
    }
    else if (b >= 0xF0 && b <= 0xF4) {
      n = 3;
      min = b === 0xF0 ? 0x90 : 0x80;
    }
    else {
      return false;
    }
    if (i + n >= bytes.length)
      return false;
    if (bytes[i + 1] < min || bytes[i + 1] > 0xBF)
      return false;
    for (let k = 2; k <= n; k++) {
      if (bytes[i + k] < 0x80 || bytes[i + k] > 0xBF)
        return false;
    }
    i += n + 1;
  }
  return true;
}

/** 尝试用指定编码解码字节流，失败时返回空串（供检测阶段评分使用） */
function tryDecode(encoding: string, bytes: Uint8Array): string {
  try {
    return new TextDecoder(encoding, { fatal: false }).decode(bytes);
  }
  catch (e: unknown) {
    logger.debug('novel-reader', `尝试 ${encoding} 解码失败`, e);
    return '';
  }
}

/** 解码结果质量评分：分值越低说明越可能为正确编码 */
function scoreDecoded(text: string): number {
  let bad = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code === 0xFFFD) {
      // 替换字符：错误解码的强信号
      bad += 3;
    }
    else if (code === 0x0000) {
      // NUL：UTF-16LE 误解码 GBK 时大量出现
      bad += 2;
    }
    else if (code >= 0xD800 && code <= 0xDFFF) {
      // 孤立代理区：非有效 Unicode 字符
      bad += 3;
    }
    else if (code < 0x20 && code !== 0x09 && code !== 0x0A && code !== 0x0D) {
      // 非法控制字符
      bad += 2;
    }
  }
  return bad;
}

/** 计算文本中 CJK 字符占比（用于平分局时区分 GB18030 与 UTF-16） */
function cjkRatio(text: string): number {
  if (!text)
    return 0;
  let cjk = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x3400 && code <= 0x9FFF) || (code >= 0xF900 && code <= 0xFAFF))
      cjk++;
  }
  return cjk / text.length;
}

/**
 * 检测 TXT 字节流的文本编码（带 BOM 精确识别，无 BOM 做启发式判定）
 * 优先级：BOM 识别 > UTF-16 双字节特征 > UTF-8 合法性 > UTF-16/GB18030 双解码质量对比
 * @param bytes 原始字节流
 */
export function detectTextEncoding(bytes: Uint8Array): string {
  // 1. BOM 精确识别
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF)
    return 'utf-8';
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE)
    return 'utf-16le';
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF)
    return 'utf-16be';

  // 2. 无 BOM：0x00 占比高则视为 UTF-16（常见汉字码位含 0x00 字节），
  //    再按 0x00 出现的字节奇偶位置区分大小端
  if (bytes.length > 0) {
    let zeroCount = 0;
    let evenZero = 0;
    let oddZero = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) {
        zeroCount++;
        if (i % 2 === 0)
          evenZero++;
        else oddZero++;
      }
    }
    if (zeroCount / bytes.length > 0.1) {
      return evenZero >= oddZero ? 'utf-16le' : 'utf-16be';
    }
  }

  // 3. 无 BOM：合法 UTF-8 优先
  if (isValidUtf8(bytes))
    return 'utf-8';

  // 4. 无 BOM 且非 UTF-8：UTF-16LE 与 GB18030（兼容 GBK / GB2312）双解码质量对比
  const leText = tryDecode('utf-16le', bytes);
  const gbText = tryDecode('gb18030', bytes);
  const leBad = scoreDecoded(leText);
  const gbBad = scoreDecoded(gbText);
  if (leBad !== gbBad)
    return leBad < gbBad ? 'utf-16le' : 'gb18030';
  // 5. 双解码均无明显乱码信号时，CJK 占比更高者判为更可能编码
  return cjkRatio(leText) >= cjkRatio(gbText) ? 'utf-16le' : 'gb18030';
}

/**
 * 将 TXT 字节流解码为文本（自动剥离 BOM）
 * @param bytes 原始字节流
 */
export function decodeTxtBuffer(bytes: Uint8Array): TxtDecodeResult {
  const encoding = detectTextEncoding(bytes);
  let body = bytes;

  // 剥离 BOM 前缀，避免其被当作正文内容
  if (encoding === 'utf-8' && bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    body = bytes.slice(3);
  }
  else if (
    (encoding === 'utf-16le' || encoding === 'utf-16be')
    && bytes.length >= 2
    && ((bytes[0] === 0xFF && bytes[1] === 0xFE) || (bytes[0] === 0xFE && bytes[1] === 0xFF))
  ) {
    body = bytes.slice(2);
  }

  try {
    return { text: new TextDecoder(encoding, { fatal: false }).decode(body), encoding };
  }
  catch (e: unknown) {
    logger.debug('novel-reader', `编码 ${encoding} 解码失败，降级 UTF-8`, e);
    return { text: new TextDecoder('utf-8', { fatal: false }).decode(body), encoding: 'utf-8' };
  }
}

/**
 * 读取本地 TXT 文件并按常见编码解码为文本
 * @param file 用户选择的 TXT 文件
 */
export async function decodeTxtFile(file: File): Promise<TxtDecodeResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return decodeTxtBuffer(bytes);
}

/** 常见中文和西方小说章节匹配正则表达式（按优先级降序） */
const CHAPTER_REGEXPS = [
  // 1. 标准中文数字章节：第1章、第一章、第一千二百三十四回、第1卷等
  /^[ \t]*第[0-9一二三四五六七八九十百千万两]+[章回节卷集幕篇话]([^\r\n]{0,40})$/m,
  // 2. 英文章节：Chapter 1 / Chapter One / CHAPTER 12
  /^[ \t]*(?:Chapter|CHAPTER)\s+([0-9a-zA-Z]+)([^\r\n]{0,40})$/m,
  // 3. 数字标点章节：1、序言 / 1. 启程 / 01 新的旅程
  /^[ \t]*(\d{1,4})[.、\s]+([^\r\n]{1,40})$/m,
  // 4. 卷/篇前缀：卷一 / 序章 / 尾声 / 番外 / 引子
  /^[ \t]*(?:卷[0-9一二三四五六七八九十百千万]+|序章|尾声|番外[0-9一二三四五六七八九十]*|引子|后记|楔子)([^\r\n]{0,40})$/m,
];

/**
 * 从文件名中提取书名与作者
 * 支持常见格式：
 * - 《书名》作者.txt
 * - 书名 - 作者.txt
 * - [作者]书名.txt
 * - 书名.txt
 */
export function extractBookMetaFromFilename(filename: string): { title: string, author: string } {
  // 去除 .txt 扩展名
  const clean = filename.replace(/\.[a-z0-9]+$/i, '').trim();

  // 1. 《书名》作者
  const matchBracket = clean.match(/《([^》]+)》\s*(.*)/);
  if (matchBracket) {
    return {
      title: matchBracket[1].trim(),
      author: matchBracket[2].trim() || '佚名',
    };
  }

  // 2. [作者]书名 或 【作者】书名
  const matchAuthorBracket = clean.match(/^[[【]([^\]】]+)[\]】]\s*(.*)/);
  if (matchAuthorBracket && matchAuthorBracket[2]) {
    return {
      title: matchAuthorBracket[2].trim(),
      author: matchAuthorBracket[1].trim(),
    };
  }

  // 3. 书名 - 作者
  for (const sep of [' - ', ' _ ', ' — ']) {
    const idx = clean.lastIndexOf(sep);
    if (idx > 0) {
      const title = clean.slice(0, idx).trim();
      const author = clean.slice(idx + sep.length).trim();
      if (title) {
        return {
          title,
          author: author || '佚名',
        };
      }
    }
  }

  // 4. 默认整串作为书名
  return {
    title: clean,
    author: '佚名',
  };
}

/**
 * 格式化段落正文文本：规范换行与首行空白
 */
export function formatChapterContent(raw: string): string {
  const lines = raw.split(/\r?\n/);
  const paragraphs: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed)
      continue;
    // 过滤常见抓取广告和乱码干扰行
    if (/本章完|无弹窗全文免费阅读|请收藏本站|笔趣阁版权所有/.test(trimmed)) {
      continue;
    }
    paragraphs.push(trimmed);
  }

  return paragraphs.join('\n\n');
}

export interface ParseTxtResult {
  chapters: Chapter[]
  chapterContents: { index: number, content: string }[]
  totalWordCount: number
}

/**
 * 解析 TXT 文件全文并进行智能分章
 * @param text TXT 全文内容
 */
export function parseTxtContent(text: string): ParseTxtResult {
  const lines = text.split(/\r?\n/);
  const detectedChapters: { title: string, lineIndex: number }[] = [];

  // 选择匹配数量最多的章节正则规则
  for (const regex of CHAPTER_REGEXPS) {
    const matches: { title: string, lineIndex: number }[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length > 50)
        continue; // 章节标题一般不超过 50 字
      const m = line.match(regex);
      if (m) {
        matches.push({ title: line.trim(), lineIndex: i });
      }
    }

    // 若找到超过 2 个章节，则认定该正则有效
    if (matches.length >= 2) {
      detectedChapters.push(...matches);
      break;
    }
  }

  const chapters: Chapter[] = [];
  const chapterContents: { index: number, content: string }[] = [];
  let totalWords = 0;

  if (detectedChapters.length > 0) {
    // 1. 检查是否存在首章前的内容（如序言、引言或前言）
    const firstLineIdx = detectedChapters[0].lineIndex;
    if (firstLineIdx > 0) {
      const preambleText = lines.slice(0, firstLineIdx).join('\n');
      const formattedPreamble = formatChapterContent(preambleText);
      if (formattedPreamble.length > 0) {
        const words = formattedPreamble.length;
        totalWords += words;
        chapters.push({
          id: 0,
          title: '序言 / 前言',
          wordCount: words,
          cached: true,
        });
        chapterContents.push({ index: 0, content: formattedPreamble });
      }
    }

    // 2. 依次切分各个章节
    for (let i = 0; i < detectedChapters.length; i++) {
      const current = detectedChapters[i];
      const next = detectedChapters[i + 1];
      const startLine = current.lineIndex + 1;
      const endLine = next ? next.lineIndex : lines.length;

      const bodyLines = lines.slice(startLine, endLine);
      const formattedContent = formatChapterContent(bodyLines.join('\n'));
      const words = formattedContent.length;
      totalWords += words;

      const chapterIndex = chapters.length;
      chapters.push({
        id: chapterIndex,
        title: current.title,
        wordCount: words,
        cached: true,
      });
      chapterContents.push({ index: chapterIndex, content: formattedContent });
    }
  }
  else {
    // 3. 兜底策略：未检测到规范章节标记，按 5000 字区间做智能分段
    const chunkSize = 5000;
    let cursor = 0;
    let partIdx = 1;

    while (cursor < text.length) {
      let nextCursor = cursor + chunkSize;
      // 尽量在换行符处断开
      if (nextCursor < text.length) {
        const newlinePos = text.indexOf('\n', nextCursor);
        if (newlinePos !== -1 && newlinePos - nextCursor < 500) {
          nextCursor = newlinePos + 1;
        }
      }
      else {
        nextCursor = text.length;
      }

      const chunkText = text.slice(cursor, nextCursor);
      const formatted = formatChapterContent(chunkText);
      const words = formatted.length;
      totalWords += words;

      const chapterIndex = chapters.length;
      chapters.push({
        id: chapterIndex,
        title: `第 ${partIdx} 部分`,
        wordCount: words,
        cached: true,
      });
      chapterContents.push({ index: chapterIndex, content: formatted });

      cursor = nextCursor;
      partIdx++;
    }
  }

  return {
    chapters,
    chapterContents,
    totalWordCount: totalWords,
  };
}
