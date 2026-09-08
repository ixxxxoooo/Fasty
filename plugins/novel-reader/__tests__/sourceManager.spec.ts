import { invoke } from '@tauri-apps/api/core';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanNovelContent, fetchOnlineChapter, fetchOnlineToc, searchOnlineBooks } from '../sources/sourceManager';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

describe('sourceManager 模块与真实抓取解析', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('cleanNovelContent', () => {
    it('应清洗 HTML 标签、脚本、推广广告与 content_tip', () => {
      const raw = `
        <div>
          <script>var a = 1;</script>
          <div id="content_tip"><b>最新网址：www.xbiqugu.la</b></div>
          <p>第一段纯净正文内容。<br>第二句。</p>
          <p>请记住笔趣阁最新章节手机版阅读网址！</p>
          <p>第二段正文内容继续展开。</p>
        </div>
      `;
      const cleaned = cleanNovelContent(raw);
      expect(cleaned).toContain('第一段纯净正文内容');
      expect(cleaned).toContain('第二段正文内容继续展开');
      expect(cleaned).not.toContain('<script>');
      expect(cleaned).not.toContain('笔趣阁');
      expect(cleaned).not.toContain('最新网址');
    });
  });

  describe('searchOnlineBooks', () => {
    it('搜索关键词时应通过 http_request 抓取并解析 HTML 表格结果', async () => {
      const mockHtml = `
        <table>
          <tr>
            <td class="even"><a href="http://www.xbiqugu.la/7/7877/">斗破苍穹</a></td>
            <td class="odd"><a href="/7/7877/1.html">大结局</a></td>
            <td class="even">天蚕土豆</td>
            <td class="odd">2026-01-01</td>
          </tr>
        </table>
      `;

      vi.mocked(invoke).mockResolvedValueOnce({
        status: 200,
        headers: {},
        body: mockHtml,
      });

      const results = await searchOnlineBooks('biquge', '斗破苍穹');
      expect(results.length).toBe(1);
      expect(results[0].title).toBe('斗破苍穹');
      expect(results[0].author).toBe('天蚕土豆');
      expect(results[0].latestChapter).toBe('大结局');
      expect(results[0].detailUrl).toBe('https://www.xbiquge.la/7/7877/');
    });

    it('空关键字时应返回空列表，不发起请求', async () => {
      const results = await searchOnlineBooks('biquge', '   ');
      expect(results).toEqual([]);
      expect(invoke).not.toHaveBeenCalled();
    });
  });

  describe('fetchOnlineToc & fetchOnlineChapter', () => {
    it('获取在线目录应解析简介与各章节 dd 链接', async () => {
      const mockTocHtml = `
        <div id="intro"><p>这里是小说简介描述内容。</p></div>
        <div id="list">
          <dl>
            <dd><a href="/7/7877/1.html">第一章 陨落的天才</a></dd>
            <dd><a href="/7/7877/2.html">第二章 斗气大陆</a></dd>
          </dl>
        </div>
      `;

      vi.mocked(invoke).mockResolvedValueOnce({
        status: 200,
        headers: {},
        body: mockTocHtml,
      });

      const toc = await fetchOnlineToc('biquge', 'https://www.xbiquge.la/7/7877/');
      expect(toc.chapters.length).toBe(2);
      expect(toc.chapters[0].title).toBe('第一章 陨落的天才');
      expect(toc.chapters[0].url).toBe('https://www.xbiquge.la/7/7877/1.html');
      expect(toc.description).toBe('这里是小说简介描述内容。');
    });

    it('获取章节正文应提取 content 节点并执行清洗', async () => {
      const mockChapterHtml = `
        <div id="content">
          <div id="content_tip"><b>最新网址：www.xbiqugu.la</b></div>
          &nbsp;&nbsp;&nbsp;&nbsp;斗之力，三段！<br /><br />
          &nbsp;&nbsp;&nbsp;&nbsp;少年面无表情，唇角泛起自嘲。
        </div>
      `;

      vi.mocked(invoke).mockResolvedValueOnce({
        status: 200,
        headers: {},
        body: mockChapterHtml,
      });

      const content = await fetchOnlineChapter('biquge', 'https://www.xbiquge.la/7/7877/1.html');
      expect(content).toContain('斗之力，三段！');
      expect(content).toContain('少年面无表情，唇角泛起自嘲。');
      expect(content).not.toContain('最新网址');
    });
  });
});
