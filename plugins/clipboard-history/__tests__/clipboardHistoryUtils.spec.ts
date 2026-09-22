// @author ixxxxoooo
// 剪贴板历史工具函数测试

import type { ClipboardCategory } from '@/types';
import { describe, expect, it } from 'vitest';
import {
  CLIPBOARD_CATEGORIES,
  contentTypeLabel,
  getFileName,
  getNextCategory,
  getPrevCategory,
  isFilePath,
  isImageContent,
  isImageFileEntry,
  parseDate,
  truncate,
} from '../clipboardHistoryUtils';

describe('clipboardHistoryUtils 分类切换', () => {
  it('分类列表包含 4 个标准分类并保序', () => {
    expect(CLIPBOARD_CATEGORIES).toEqual(['all', 'text', 'image', 'favorites']);
  });

  it('getNextCategory 依次向右切换并循环回首项', () => {
    expect(getNextCategory('all')).toBe('text');
    expect(getNextCategory('text')).toBe('image');
    expect(getNextCategory('image')).toBe('favorites');
    expect(getNextCategory('favorites')).toBe('all');
  });

  it('getPrevCategory 依次向左切换并循环至末项', () => {
    expect(getPrevCategory('all')).toBe('favorites');
    expect(getPrevCategory('favorites')).toBe('image');
    expect(getPrevCategory('image')).toBe('text');
    expect(getPrevCategory('text')).toBe('all');
  });

  it('未知分类传入时安全回退到 all', () => {
    expect(getNextCategory('unknown' as unknown as ClipboardCategory)).toBe('all');
    expect(getPrevCategory('unknown' as unknown as ClipboardCategory)).toBe('all');
  });
});

describe('clipboardHistoryUtils 常用工具函数', () => {
  it('isImageFileEntry 判定绝对路径落盘图片', () => {
    expect(
      isImageFileEntry({
        id: 1,
        content: '/Users/test/pic.png',
        content_type: 'image',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(true);
    expect(
      isImageFileEntry({
        id: 2,
        content: 'data:image/png;base64,...',
        content_type: 'image',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(false);
    expect(
      isImageFileEntry({
        id: 3,
        content: '/Users/test/doc.txt',
        content_type: 'file',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(false);
  });

  it('isImageContent 判定各类图片条目', () => {
    expect(
      isImageContent({
        id: 1,
        content: 'data:image/jpeg;base64,...',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(true);
    expect(
      isImageContent({
        id: 2,
        content: 'https://example.com/logo.png',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(true);
    expect(
      isImageContent({
        id: 3,
        content: 'hello world',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(false);
  });

  it('isFilePath 判定文件路径', () => {
    expect(
      isFilePath({
        id: 1,
        content: '/Applications/Fasty.app',
        content_type: 'file',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(true);
    expect(
      isFilePath({
        id: 2,
        content: '/Users/test/document.pdf',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(true);
    expect(
      isFilePath({
        id: 3,
        content: 'not a path',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: '',
      }),
    ).toBe(false);
  });

  it('getFileName 提取路径最后一段', () => {
    expect(getFileName('/a/b/c.png')).toBe('c.png');
    expect(getFileName('simple.txt')).toBe('simple.txt');
  });

  it('parseDate 支持常见时间格式', () => {
    const d = parseDate('2026-09-22 10:00:00');
    expect(d.toISOString()).toBe('2026-09-22T10:00:00.000Z');
  });

  it('truncate 截断长文本', () => {
    expect(truncate('hello', 10)).toBe('hello');
    expect(truncate('hello world', 5)).toBe('hello...');
  });

  it('contentTypeLabel 映射翻译 key', () => {
    const mockT = (k: string) => `trans:${k}`;
    expect(contentTypeLabel('text', mockT)).toBe('trans:clipboard.text');
    expect(contentTypeLabel('image', mockT)).toBe('trans:clipboard.image');
    expect(contentTypeLabel('other', mockT)).toBe('other');
  });
});
