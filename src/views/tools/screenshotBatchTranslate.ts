// @author ixxxxoooo
// 截图翻译：一律译为中文；尽量一次接口，失败再按块并发

import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';
import { isMostlyChinese, mapPool } from './screenshotTranslateUtils';

const FALLBACK_CONCURRENCY = 3;
/** MyMemory 为 GET，过长易失败，超过则分批/回退 */
const BATCH_MAX_CHARS = 1600;

/**
 * 将多段文本译为中文。
 * - 已是中文的段落直接保留
 * - 优先合并为一次 translate_text
 * - 行数对不齐或失败时再按块并发
 */
export async function translateTextsToChinese(texts: string[]): Promise<string[]> {
  if (!texts.length)
    return [];

  const results = texts.slice();
  const pending: { index: number, text: string }[] = [];
  texts.forEach((text, index) => {
    const source = text.trim();
    if (!source || isMostlyChinese(source))
      return;
    pending.push({ index, text: source });
  });

  if (!pending.length)
    return results;

  const applied = await tryBatchTranslate(pending);
  if (applied) {
    for (const item of applied) results[item.index] = item.translated;
    return results;
  }

  await mapPool(pending, FALLBACK_CONCURRENCY, async (item) => {
    try {
      const translated = await invoke<string>('translate_text', {
        text: item.text,
        from: 'auto',
        to: 'zh-CN',
      });
      results[item.index] = (translated || item.text).trim();
    }
    catch (error: unknown) {
      logger.warn('screenshot-translate', `单块译中失败: ${item.text.slice(0, 24)}`, error);
      results[item.index] = item.text;
    }
  });
  return results;
}

/** 单段译中文 */
export async function translateTextToChinese(text: string): Promise<string> {
  const source = text.trim();
  if (!source)
    return text;
  if (isMostlyChinese(source))
    return source;
  const list = await translateTextsToChinese([source]);
  return list[0] || source;
}

async function tryBatchTranslate(
  pending: { index: number, text: string }[],
): Promise<{ index: number, translated: string }[] | null> {
  if (pending.length === 1) {
    try {
      const translated = await invoke<string>('translate_text', {
        text: pending[0].text,
        from: 'auto',
        to: 'zh-CN',
      });
      return [{ index: pending[0].index, translated: (translated || pending[0].text).trim() }];
    }
    catch (error: unknown) {
      logger.warn('screenshot-translate', '单段批量译中失败', error);
      return null;
    }
  }

  const joined = pending.map(p => p.text).join('\n');
  if (joined.length > BATCH_MAX_CHARS)
    return null;

  try {
    const translated = await invoke<string>('translate_text', {
      text: joined,
      from: 'auto',
      to: 'zh-CN',
    });
    const lines = translated.split(/\r?\n/);
    if (lines.length !== pending.length) {
      logger.debug('screenshot-translate', `批量译中行数不匹配 ${lines.length}/${pending.length}，回退按块`);
      return null;
    }
    return pending.map((p, i) => ({
      index: p.index,
      translated: (lines[i] || p.text).trim(),
    }));
  }
  catch (error: unknown) {
    logger.warn('screenshot-translate', '批量译中失败，回退按块', error);
    return null;
  }
}
