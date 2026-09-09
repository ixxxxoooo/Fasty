/**
 * @author ixxxxoooo
 * 翻译助手语言推断与处理工具
 */

/**
 * 根据输入文本智能探测语言
 * 支持中文、日文假名、韩文谚文、俄文西里尔字母，其余默认归类为 en
 *
 * @param text 输入文本
 * @returns 语言代号（如 'zh-CN' | 'ja' | 'ko' | 'ru' | 'en'）
 */
export function detectLanguage(text: string): string {
  if (!text || !text.trim()) {
    return 'en';
  }

  // 优先匹配日文平假名/片假名（避免含有汉字的日文被误判为纯中文）
  if (/[\u3040-\u30FF]/.test(text)) {
    return 'ja';
  }

  // 韩文谚文音节与字母
  if (/[\uAC00-\uD7AF]/.test(text)) {
    return 'ko';
  }

  // 俄语/斯拉夫语西里尔字母
  if (/[\u0400-\u04FF]/.test(text)) {
    return 'ru';
  }

  // 中文 CJK 统一表意文字
  if (/[\u4E00-\u9FFF]/.test(text)) {
    return 'zh-CN';
  }

  return 'en';
}

/**
 * 检测文本是否包含中文字符
 *
 * @param text 输入文本
 */
export function hasChinese(text: string): boolean {
  return /[\u4E00-\u9FFF]/.test(text);
}

/**
 * 计算实际生效的源语言与目标语言
 *
 * @param sourceLang 用户选择的源语言（'auto' 或具体语言代号）
 * @param targetLang 用户选择的目标语言（具体语言代号）
 * @param text 输入框中的待翻译文本
 * @returns 实际生效的 source 与 target 语言代号
 */
export function resolveEffectiveLanguages(
  sourceLang: string,
  targetLang: string,
  text: string,
): { source: string, target: string } {
  if (sourceLang !== 'auto') {
    return {
      source: sourceLang,
      target: targetLang,
    };
  }

  const detected = detectLanguage(text);

  // 如果用户选择的目标语言与检测到的源语言不一致，则尊重用户的目标语言选择
  if (targetLang && targetLang !== detected) {
    return {
      source: detected,
      target: targetLang,
    };
  }

  // 目标语言与检测到的源语言冲突时（如输入中文且目标也是中文）自动 fallback
  const fallbackTarget = detected === 'zh-CN' ? 'en' : 'zh-CN';
  return {
    source: detected,
    target: fallbackTarget,
  };
}

/**
 * 语言对调处理
 *
 * @param sourceLang 当前源语言
 * @param targetLang 当前目标语言
 * @param effectiveSource 当前生效的源语言
 * @param effectiveTarget 当前生效的目标语言
 * @returns 对调后的源语言与目标语言
 */
export function swapLanguages(
  sourceLang: string,
  targetLang: string,
  effectiveSource: string,
  effectiveTarget: string,
): { newSource: string, newTarget: string } {
  if (sourceLang !== 'auto') {
    return {
      newSource: targetLang,
      newTarget: sourceLang,
    };
  }

  return {
    newSource: effectiveTarget,
    newTarget: effectiveSource,
  };
}
