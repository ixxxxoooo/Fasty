// @author ixxxxoooo
import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import {
  decodeTxtBuffer,
  detectTextEncoding,
  extractBookMetaFromFilename,
  formatChapterContent,
  isValidUtf8,
  parseTxtContent,
} from '../parser/txtParser';

describe('txtParser', () => {
  describe('extractBookMetaFromFilename', () => {
    it('应正确解析 《书名》作者.txt 格式', () => {
      const res = extractBookMetaFromFilename('《三体：黑暗森林》刘慈欣.txt');
      expect(res.title).toBe('三体：黑暗森林');
      expect(res.author).toBe('刘慈欣');
    });

    it('应正确解析 [作者]书名.txt 格式', () => {
      const res = extractBookMetaFromFilename('[鲁迅]朝花夕拾.txt');
      expect(res.title).toBe('朝花夕拾');
      expect(res.author).toBe('鲁迅');
    });

    it('应正确解析 书名 - 作者.txt 格式', () => {
      const res = extractBookMetaFromFilename('雪中悍刀行 - 烽火戏诸侯.txt');
      expect(res.title).toBe('雪中悍刀行');
      expect(res.author).toBe('烽火戏诸侯');
    });

    it('应正确处理无作者标识的纯文件名', () => {
      const res = extractBookMetaFromFilename('平凡的世界.txt');
      expect(res.title).toBe('平凡的世界');
      expect(res.author).toBe('佚名');
    });
  });

  describe('formatChapterContent', () => {
    it('应清洗广告行并规整段落换行', () => {
      const raw = `
      第一段内容。
      本章完，请收藏本站。
      
      第二段内容。
      `;
      const formatted = formatChapterContent(raw);
      expect(formatted).toBe('第一段内容。\n\n第二段内容。');
      expect(formatted).not.toContain('本章完');
    });
  });

  describe('txt 编码检测与解码（utf-8 / utf-16 / gbk / gb2312 / gb18030）', () => {
    const sample = '中文测试';

    it('带 BOM 的 UTF-8 文件应识别为 utf-8 并剥离 BOM', () => {
      const bytes = new Uint8Array([0xEF, 0xBB, 0xBF, ...Buffer.from(sample, 'utf8')]);
      expect(detectTextEncoding(bytes)).toBe('utf-8');
      const { text, encoding } = decodeTxtBuffer(bytes);
      expect(encoding).toBe('utf-8');
      expect(text).toBe(sample);
    });

    it('无 BOM 的合法 UTF-8 中文应识别为 utf-8', () => {
      const bytes = new Uint8Array(Buffer.from(sample, 'utf8'));
      expect(detectTextEncoding(bytes)).toBe('utf-8');
      expect(decodeTxtBuffer(bytes).text).toBe(sample);
    });

    it('带 BOM 的 UTF-16LE 文件应正确解码', () => {
      const body = Buffer.from(sample, 'utf16le');
      const bytes = new Uint8Array([0xFF, 0xFE, ...body]);
      expect(detectTextEncoding(bytes)).toBe('utf-16le');
      expect(decodeTxtBuffer(bytes).text).toBe(sample);
    });

    it('带 BOM 的 UTF-16BE 文件应正确解码', () => {
      const be = Buffer.from(sample, 'utf16le').swap16();
      const bytes = new Uint8Array([0xFE, 0xFF, ...be]);
      expect(detectTextEncoding(bytes)).toBe('utf-16be');
      expect(decodeTxtBuffer(bytes).text).toBe(sample);
    });

    it('无 BOM 的 UTF-16LE 应通过双字节特征识别', () => {
      const bytes = new Uint8Array(Buffer.from(sample, 'utf16le'));
      expect(detectTextEncoding(bytes)).toBe('utf-16le');
      expect(decodeTxtBuffer(bytes).text).toBe(sample);
    });

    it('gbk/gb2312/gb18030 中文（无 BOM）应识别并解码为 gb18030', () => {
      // 「中文测试」的 GBK/GB2312/GB18030 字节（汉字区域三者编码一致）
      const bytes = new Uint8Array([0xD6, 0xD0, 0xCE, 0xC4, 0xB2, 0xE2, 0xCA, 0xD4]);
      expect(isValidUtf8(bytes)).toBe(false);
      expect(detectTextEncoding(bytes)).toBe('gb18030');
      const { text, encoding } = decodeTxtBuffer(bytes);
      expect(encoding).toBe('gb18030');
      expect(text).toBe(sample);
    });

    it('纯 ASCII 内容应识别为 utf-8 且原样保留', () => {
      const bytes = new Uint8Array(Buffer.from('Chapter 1 Hello', 'ascii'));
      expect(detectTextEncoding(bytes)).toBe('utf-8');
      expect(decodeTxtBuffer(bytes).text).toBe('Chapter 1 Hello');
    });
  });

  describe('parseTxtContent', () => {
    it('应能正确识别中文章节标题并切分正文', () => {
      const txt = `本书写于2026年。
前言介绍内容。

第一章 初始世界
在一个遥远的地方，故事开始了。
风吹过树林。

第二章 踏上征程
主人公背起行囊，离开了故乡。
前路漫漫。

第三章 终章归来
胜利归来，天下太平。`;

      const result = parseTxtContent(txt);
      expect(result.chapters.length).toBe(4); // 序言 + 3个章节
      expect(result.chapters[0].title).toBe('序言 / 前言');
      expect(result.chapterContents[0].content).toContain('本书写于2026年');

      expect(result.chapters[1].title).toBe('第一章 初始世界');
      expect(result.chapterContents[1].content).toContain('在一个遥远的地方');

      expect(result.chapters[2].title).toBe('第二章 踏上征程');
      expect(result.chapterContents[2].content).toContain('主人公背起行囊');

      expect(result.chapters[3].title).toBe('第三章 终章归来');
    });

    it('无显式章节标记时应自动按区间分块', () => {
      const longText = '这是一段普通的文本内容。'.repeat(600); // 约 7200 字
      const result = parseTxtContent(longText);

      expect(result.chapters.length).toBeGreaterThanOrEqual(2);
      expect(result.chapters[0].title).toBe('第 1 部分');
      expect(result.chapters[1].title).toBe('第 2 部分');
    });
  });
});
