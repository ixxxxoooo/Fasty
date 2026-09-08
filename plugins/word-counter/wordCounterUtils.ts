// @author ixxxxoooo
/** 字数统计与多维文本特征分析算法 */

export interface WordCountResult {
  chars: number
  charsNoSpace: number
  words: number
  lines: number
  paragraphs: number
  cnChars: number
  enWords: number
  punctuations: number
  numbers: number
  readingSeconds: number
  speechSeconds: number
}

/** 预设示范文本 */
export const SAMPLE_TEXT
  = 'Fasty 是一款轻量、极速且功能强大的现代化 macOS 原生桌面效率助手。\n\n'
    + 'It seamlessly combines a spotlight launcher, clipboard manager, and smart quick tools with zero latency. '
    + '不仅支持全键盘流驱动，还内置了 AI 对话、天气预报、屏幕截图与双语互译能力，让桌面工作更专注自然！';

/**
 * 多维文本分析算法
 * @param text 待分析文本
 * @returns 统计指标集合
 */
export function analyzeText(text: string): WordCountResult {
  if (!text) {
    return {
      chars: 0,
      charsNoSpace: 0,
      words: 0,
      lines: 0,
      paragraphs: 0,
      cnChars: 0,
      enWords: 0,
      punctuations: 0,
      numbers: 0,
      readingSeconds: 0,
      speechSeconds: 0,
    };
  }

  const chars = text.length;
  const charsNoSpace = text.replace(/\s/g, '').length;
  const lines = text.split('\n').length;

  // 有效段落数（排除空行）
  const paragraphs = text
    .split('\n')
    .map(p => p.trim())
    .filter(p => p.length > 0)
    .length;

  // 中文字符（CJK 统一汉字扩展区）
  const cnMatches = text.match(/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/g);
  const cnChars = cnMatches ? cnMatches.length : 0;

  // 英文单词（含撇号与连字符）
  const enMatches = text.match(/\b[a-z]+(?:['\-][a-z]+)*\b/gi);
  const enWords = enMatches ? enMatches.length : 0;

  // 总字词数 = 英文单词 + 中文字数
  const words = enWords + cnChars;

  // 标点符号统计（中英全半角符号）
  const punctMatches = text.match(/[，。！？；：、“”‘’（）《》【】…—～,.!?;:'"()<>[\]{}`~\\/@#$%^&*+=|_-]/g);
  const punctuations = punctMatches ? punctMatches.length : 0;

  // 数字字符统计
  const numberMatches = text.match(/\d/g);
  const numbers = numberMatches ? numberMatches.length : 0;

  // 预估阅读耗时（中文 ~350 字/分，英文 ~200 词/分）
  const readingMinutes = cnChars / 350 + enWords / 200;
  const readingSeconds = Math.max(1, Math.round(readingMinutes * 60));

  // 预估演讲/朗读耗时（~180 字/分）
  const speechMinutes = (cnChars + enWords) / 180;
  const speechSeconds = Math.max(1, Math.round(speechMinutes * 60));

  return {
    chars,
    charsNoSpace,
    words,
    lines,
    paragraphs,
    cnChars,
    enWords,
    punctuations,
    numbers,
    readingSeconds,
    speechSeconds,
  };
}

/**
 * 格式化耗时展示
 * @param totalSeconds 秒数
 */
export function formatDuration(totalSeconds: number): { minutes: number, seconds: number, text: string } {
  if (totalSeconds <= 0) {
    return { minutes: 0, seconds: 0, text: '0 秒' };
  }
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m === 0) {
    return { minutes: 0, seconds: s, text: `${s} 秒` };
  }
  if (s === 0) {
    return { minutes: m, seconds: 0, text: `${m} 分钟` };
  }
  return { minutes: m, seconds: s, text: `${m} 分 ${s} 秒` };
}

/**
 * 生成完整的纯文本统计分析报告
 */
export function generateReport(metrics: WordCountResult, title = '【文本统计报告】'): string {
  const read = formatDuration(metrics.readingSeconds);
  const speech = formatDuration(metrics.speechSeconds);

  return [
    title,
    '----------------------------------------',
    `• 中文字数 (CN)     : ${metrics.cnChars} 字`,
    `• 英文单词 (EN)     : ${metrics.enWords} 词`,
    `• 总字词数 (Words)  : ${metrics.words}`,
    `• 总字符数 (Chars)  : ${metrics.chars} 字符`,
    `• 不含空格字符数   : ${metrics.charsNoSpace} 字符`,
    `• 总行数           : ${metrics.lines} 行`,
    `• 有效段落数       : ${metrics.paragraphs} 段`,
    `• 标点符号数       : ${metrics.punctuations} 个`,
    `• 数字字符数       : ${metrics.numbers} 个`,
    `• 预估阅读时间     : 约 ${read.text}`,
    `• 预估朗读时间     : 约 ${speech.text}`,
    '----------------------------------------',
    'Powered by Fasty 字数统计助手',
  ].join('\n');
}
