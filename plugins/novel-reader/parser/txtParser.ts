// @author ixxxxoooo
/**
 * 本地 TXT 小说智能正则分章与格式规整引擎
 */
import type { Chapter } from '../types';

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
