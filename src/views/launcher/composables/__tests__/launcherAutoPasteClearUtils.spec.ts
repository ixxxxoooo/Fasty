// @author ixxxxoooo
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseAutoClearDelayMs,
  parseAutoPasteWindowMs,
  parseClipboardCreatedAtMs,
  resolveAutoPasteText,
} from '../launcherAutoPasteClearUtils';

describe('launcherAutoPasteClearUtils', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('parseAutoPasteWindowMs', () => {
    it('关闭或非法值返回 null', () => {
      expect(parseAutoPasteWindowMs('off')).toBeNull();
      expect(parseAutoPasteWindowMs('')).toBeNull();
      expect(parseAutoPasteWindowMs('abc')).toBeNull();
      expect(parseAutoPasteWindowMs('0')).toBeNull();
      expect(parseAutoPasteWindowMs('-1')).toBeNull();
    });

    it('解析正整数毫秒', () => {
      expect(parseAutoPasteWindowMs('5000')).toBe(5000);
      expect(parseAutoPasteWindowMs('60000')).toBe(60000);
    });
  });

  describe('parseAutoClearDelayMs', () => {
    it('关闭返回 null，0 表示立即', () => {
      expect(parseAutoClearDelayMs('off')).toBeNull();
      expect(parseAutoClearDelayMs('')).toBeNull();
      expect(parseAutoClearDelayMs('0')).toBe(0);
      expect(parseAutoClearDelayMs('180000')).toBe(180000);
    });
  });

  describe('parseClipboardCreatedAtMs', () => {
    it('解析 ISO 与 SQLite 时间', () => {
      expect(parseClipboardCreatedAtMs('2026-09-10T02:00:00Z')).toBe(Date.parse('2026-09-10T02:00:00Z'));
      expect(parseClipboardCreatedAtMs('2026-09-10 02:00:00')).toBe(Date.parse('2026-09-10T02:00:00Z'));
      expect(parseClipboardCreatedAtMs('')).toBeNull();
    });
  });

  describe('resolveAutoPasteText', () => {
    const now = Date.parse('2026-09-10T12:00:05.000Z');

    it('窗口内文本应返回内容', () => {
      const text = resolveAutoPasteText(
        {
          content: '  hello  ',
          content_type: 'text',
          created_at: '2026-09-10T12:00:00Z',
        },
        5000,
        now,
      );
      expect(text).toBe('hello');
    });

    it('超时、非文本、空内容返回 null', () => {
      expect(
        resolveAutoPasteText(
          {
            content: 'hello',
            content_type: 'text',
            created_at: '2026-09-10T11:59:50Z',
          },
          5000,
          now,
        ),
      ).toBeNull();

      expect(
        resolveAutoPasteText(
          {
            content: '/tmp/a.png',
            content_type: 'image',
            created_at: '2026-09-10T12:00:00Z',
          },
          5000,
          now,
        ),
      ).toBeNull();

      expect(
        resolveAutoPasteText(
          {
            content: '   ',
            content_type: 'text',
            created_at: '2026-09-10T12:00:00Z',
          },
          5000,
          now,
        ),
      ).toBeNull();

      expect(resolveAutoPasteText(undefined, 5000, now)).toBeNull();
    });
  });
});
