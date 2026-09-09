/**
 * @author ixxxxoooo
 */
import { describe, expect, it } from 'vitest';
import { detectLanguage, hasChinese, resolveEffectiveLanguages, swapLanguages } from '../langUtils';

describe('langUtils', () => {
  describe('hasChinese', () => {
    it('正确识别是否含中文字符', () => {
      expect(hasChinese('hello')).toBe(false);
      expect(hasChinese('hello 世界')).toBe(true);
      expect(hasChinese('')).toBe(false);
    });
  });
  describe('detectLanguage', () => {
    it('空文本默认检测为 en', () => {
      expect(detectLanguage('')).toBe('en');
      expect(detectLanguage('   ')).toBe('en');
    });

    it('检测英文文本', () => {
      expect(detectLanguage('Hello world')).toBe('en');
    });

    it('检测中文文本', () => {
      expect(detectLanguage('你好，世界')).toBe('zh-CN');
      expect(detectLanguage('This is a test 带有中文')).toBe('zh-CN');
    });

    it('检测日文假名', () => {
      expect(detectLanguage('こんにちは')).toBe('ja');
      expect(detectLanguage('カタカナ')).toBe('ja');
    });

    it('检测韩文谚文', () => {
      expect(detectLanguage('안녕하세요')).toBe('ko');
    });

    it('检测俄语西里尔字母', () => {
      expect(detectLanguage('Привет мир')).toBe('ru');
    });
  });

  describe('resolveEffectiveLanguages', () => {
    it('当 sourceLang 非 auto 时直接使用指定的 source 与 target', () => {
      const res = resolveEffectiveLanguages('en', 'ja', 'Hello world');
      expect(res).toEqual({ source: 'en', target: 'ja' });
    });

    it('当 sourceLang 为 auto 时，正确推断源语言且尊重不冲突的目标语言', () => {
      // 输入中文，目标语言为日文
      const zhToJa = resolveEffectiveLanguages('auto', 'ja', '测试');
      expect(zhToJa).toEqual({ source: 'zh-CN', target: 'ja' });

      // 输入中文，目标语言为英文
      const zhToEn = resolveEffectiveLanguages('auto', 'en', '测试');
      expect(zhToEn).toEqual({ source: 'zh-CN', target: 'en' });

      // 输入英文，目标语言为日文
      const enToJa = resolveEffectiveLanguages('auto', 'ja', 'Hello');
      expect(enToJa).toEqual({ source: 'en', target: 'ja' });

      // 输入日文，目标语言为中文
      const jaToZh = resolveEffectiveLanguages('auto', 'zh-CN', 'こんにちは');
      expect(jaToZh).toEqual({ source: 'ja', target: 'zh-CN' });
    });

    it('当 sourceLang 为 auto 且目标语言与检测到的源语言相同时自动 fallback', () => {
      // 源语言检测为中文，而目标语言也选了中文 -> fallback 为英文
      const conflictZh = resolveEffectiveLanguages('auto', 'zh-CN', '测试');
      expect(conflictZh).toEqual({ source: 'zh-CN', target: 'en' });

      // 源语言检测为英文，而目标语言也选了英文 -> fallback 为中文
      const conflictEn = resolveEffectiveLanguages('auto', 'en', 'Hello');
      expect(conflictEn).toEqual({ source: 'en', target: 'zh-CN' });

      // 源语言检测为日文，而目标语言也选了日文 -> fallback 为中文
      const conflictJa = resolveEffectiveLanguages('auto', 'ja', 'こんにちは');
      expect(conflictJa).toEqual({ source: 'ja', target: 'zh-CN' });
    });
  });

  describe('swapLanguages', () => {
    it('当源语言不是 auto 时直接对调两端', () => {
      const swapped = swapLanguages('en', 'zh-CN', 'en', 'zh-CN');
      expect(swapped).toEqual({ newSource: 'zh-CN', newTarget: 'en' });
    });

    it('当源语言是 auto 时将有效目标语言和源语言显式对调', () => {
      const swapped = swapLanguages('auto', 'ja', 'zh-CN', 'ja');
      expect(swapped).toEqual({ newSource: 'ja', newTarget: 'zh-CN' });
    });
  });
});
