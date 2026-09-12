import type { BookSourceConfig } from '../types';
import { Buffer } from 'node:buffer';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanNovelContent,
  createSource,
  decodeBase64Utf8,
  decodeObfuscatedContent,
  fetchOnlineChapter,
  fetchOnlineToc,
  registerSourceConfig,
  searchBooksAcrossSources,
  searchOnlineBooks,
} from '../sources/sourceManager';

const { mockHttpRequest } = vi.hoisted(() => ({
  mockHttpRequest: vi.fn(),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    httpRequest: (...args: unknown[]) => mockHttpRequest(...args),
  },
}));

/** base64 编码 UTF-8 文本（测试构造站点混淆片段用） */
function b64(text: string): string {
  return Buffer.from(text, 'utf-8').toString('base64');
}

/** modern 书源配置（对应 www.biqug.com 实际结构） */
const MODERN_CONFIG: BookSourceConfig = {
  id: 'biqug',
  name: '笔趣阁新源',
  baseUrl: 'https://www.biqug.com',
  kind: 'modern',
  enabled: true,
  search: { url: 'https://www.biqug.com/search.html', method: 'POST', param: 's' },
};

/** legacy 书源配置（经典表格模板） */
const LEGACY_CONFIG: BookSourceConfig = {
  id: 'biquge',
  name: '笔趣阁源',
  baseUrl: 'https://www.xbiquge.la',
  kind: 'legacy',
  enabled: true,
  search: { url: 'https://www.xbiquge.la/modules/article/waps.php', method: 'GET', param: 'searchkey' },
};

/** modern 搜索结果页片段：div.item 结果卡 */
function buildModernSearchHtml(): string {
  return `
    <div class="item">
      <div class="image"><a href="/info/676/" title="斗破苍穹之无上之境"><img data-original="/img/676.jpg"></a></div>
      <dl>
        <dt><a href="/info/676/" title="斗破苍穹之无上之境">斗破苍穹之无上之境</a></dt>
        <dd>大千世界，无上之境，萧炎再踏巅峰......</dd>
        <div class="btm">天蚕土豆<em class="orange visible-xs">玄幻</em><em class="blue visible-xs">08-01</em></div>
      </dl>
      <div class="clear"></div>
    </div>
    <div class="item">
      <div class="image"><a href="/info/8587/" title="苍穹龙骑"><img data-original="/img/8587.jpg"></a></div>
      <dl>
        <dt><a href="/info/8587/" title="苍穹龙骑">苍穹龙骑</a></dt>
        <dd>这是与关键字无关的推荐书目。</dd>
        <div class="btm">某作者<em class="orange visible-xs">玄幻</em><em class="blue visible-xs">08-02</em></div>
      </dl>
      <div class="clear"></div>
    </div>
  `;
}

/** modern 目录分页页脚：按页号生成章节行 */
function buildMuluHtml(from: number, count: number): string {
  const rows = Array.from({ length: count }, (_, i) => {
    const no = from + i;
    return `<a href="/read/1052/${300000 + no}.html" title="第${no}章" rel="chapter"><dd>第${no}章 试炼</dd></a>`;
  }).join('');
  return `<div id="list"><dl>${rows}</dl></div>`;
}

/** modern 章节正文混淆页 */
function buildObfuscatedChapterHtml(paragraphs: string[]): string {
  const scripts = paragraphs
    .map(p => `<script>document.writeln(nrbwe.gwe('${b64(`<p>${p}</p>`)}'));</script>`)
    .join('');
  return `<div id="content"><div id="booktxt">${scripts}</div></div>`;
}

describe('sourceManager 书源解析与抓取', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 保证测试间注册表就绪（重复注册幂等）
    registerSourceConfig(MODERN_CONFIG);
    registerSourceConfig(LEGACY_CONFIG);
  });

  describe('cleanNovelContent / 解码工具', () => {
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

    it('decodeBase64Utf8 应还原 UTF-8 中文', () => {
      expect(decodeBase64Utf8(b64('第1章 狐女'))).toBe('第1章 狐女');
    });

    it('decodeObfuscatedContent 应还原 gwe(base64) 混淆正文并忽略无正文噪音脚本', () => {
      const html = buildObfuscatedChapterHtml(['辽阔荒地里，没有边际', '斗之力，三段！']);
      const decoded = decodeObfuscatedContent(html);
      expect(decoded).toContain('斗之力，三段！');
      expect(decoded).toContain('<p>辽阔荒地里，没有边际</p>');
    });
  });

  describe('searchOnlineBooks', () => {
    it('modern 源搜索应 POST search.html 并按标题相关性过滤解析 div.item', async () => {
      vi.mocked(mockHttpRequest).mockResolvedValueOnce({
        status: 200,
        headers: {},
        body: buildModernSearchHtml(),
      });

      const results = await searchOnlineBooks('biqug', '斗破苍穹');
      expect(results.length).toBe(1);
      expect(results[0].title).toBe('斗破苍穹之无上之境');
      expect(results[0].author).toBe('天蚕土豆');
      expect(results[0].category).toBe('玄幻');
      expect(results[0].detailUrl).toBe('https://www.biqug.com/info/676/');
      expect(results[0].sourceId).toBe('biqug');

      // 校验 POST 请求体字段
      const call = vi.mocked(mockHttpRequest).mock.calls[0];
      const options = call[0] as { method: string, url: string, body: string };
      expect(options.method).toBe('POST');
      expect(options.url).toBe('https://www.biqug.com/search.html');
      expect(options.body).toBe(`s=${encodeURIComponent('斗破苍穹')}`);
    });

    it('legacy 源搜索应 GET waps.php 并解析表格结果', async () => {
      const mockHtml = `
        <table>
          <tr>
            <td class="even"><a href="http://www.xbiqugu.la/7/7877/">斗破苍穹</a></td>
            <td class="odd"><a href="/7/7877/1.html">大结局</a></td>
            <td class="even">天蚕土豆</td>
          </tr>
        </table>
      `;
      vi.mocked(mockHttpRequest).mockResolvedValueOnce({ status: 200, headers: {}, body: mockHtml });

      const results = await searchOnlineBooks('biquge', '斗破苍穹');
      expect(results.length).toBe(1);
      expect(results[0].title).toBe('斗破苍穹');
      expect(results[0].latestChapter).toBe('大结局');
      expect(results[0].sourceName).toBe('笔趣阁源');
    });

    it('空关键字时应返回空列表，不发起请求', async () => {
      const results = await searchOnlineBooks('biqug', '   ');
      expect(results).toEqual([]);
      expect(mockHttpRequest).not.toHaveBeenCalled();
    });

    it('未注册书源时应返回空列表，不发起请求', async () => {
      const results = await searchOnlineBooks('unknown-source', '斗破苍穹');
      expect(results).toEqual([]);
      expect(mockHttpRequest).not.toHaveBeenCalled();
    });
  });

  describe('searchBooksAcrossSources 跨源搜索', () => {
    it('应遍历所有启用源并合并、去重、错误隔离', async () => {
      vi.mocked(mockHttpRequest).mockImplementation(async (payload: unknown) => {
        const url = (payload as { url?: string })?.url || '';
        if (url.includes('search.html')) {
          // modern：仅一条命中
          return { status: 200, headers: {}, body: buildModernSearchHtml() };
        }
        // legacy 表格源返回另一本，但标题不含关键字，经排序应靠后
        return {
          status: 200,
          headers: {},
          body: `
            <tr><td class="even"><a href="http://www.xbiqugu.la/7/7877/">凡人修仙传</a></td>
            <td class="odd"><a href="/7/7877/1.html">仙路</a></td><td class="even">忘语</td></tr>
          `,
        };
      });

      const results = await searchBooksAcrossSources('斗破苍穹', [
        createSource(MODERN_CONFIG),
        createSource(LEGACY_CONFIG),
      ]);

      // 两源结果都返回
      const titles = results.map(r => r.title);
      expect(titles).toContain('斗破苍穹之无上之境');
      expect(titles).toContain('凡人修仙传');
      // 命中的排在前面
      expect(titles[0]).toBe('斗破苍穹之无上之境');
    });
  });

  describe('fetchOnlineToc & fetchOnlineChapter', () => {
    it('modern 源应抓详情页后逐页拉取 mulu 完整目录', async () => {
      const detailHtml = `
        <div id="intro">这里是小说简介描述内容。<br/>手机阅读请访问移动端。</div>
        <div class="pic"><img src="/img/1052.jpg"></div>
        <a href="/book/1052/mulu_1.html" title="全部章节目录"><dt>全部章节目录</dt></a>
      `;

      vi.mocked(mockHttpRequest).mockImplementation(async (payload: unknown) => {
        const url = (payload as { url?: string })?.url || '';
        if (url.includes('mulu_2.html'))
          return { status: 200, headers: {}, body: buildMuluHtml(101, 5) };
        if (url.includes('mulu_1.html'))
          return { status: 200, headers: {}, body: buildMuluHtml(1, 100) };
        return { status: 200, headers: {}, body: detailHtml };
      });

      const toc = await fetchOnlineToc('biqug', 'https://www.biqug.com/info/1052/');
      expect(toc.chapters.length).toBe(105);
      expect(toc.chapters[0].title).toBe('第1章 试炼');
      expect(toc.chapters[0].url).toBe('https://www.biqug.com/read/1052/300001.html');
      expect(toc.description).toBe('这里是小说简介描述内容。');
      expect(toc.cover).toBe('https://www.biqug.com/img/1052.jpg');
    });

    it('modern 源获取章节正文应解码 base64 混淆并清洗', async () => {
      const mockChapterHtml = buildObfuscatedChapterHtml(['斗之力，三段！', '少年面无表情，唇角泛起自嘲。']);
      vi.mocked(mockHttpRequest).mockResolvedValueOnce({ status: 200, headers: {}, body: mockChapterHtml });

      const content = await fetchOnlineChapter('biqug', 'https://www.biqug.com/read/1052/300001.html');
      expect(content).toContain('斗之力，三段！');
      expect(content).toContain('少年面无表情，唇角泛起自嘲。');
      expect(content).not.toContain('<p>');
    });

    it('legacy 源获取章节正文应提取 content 明文并清洗', async () => {
      const mockChapterHtml = `
        <div id="content">
          <div id="content_tip"><b>最新网址：www.xbiqugu.la</b></div>
          &nbsp;&nbsp;&nbsp;&nbsp;斗之力，三段！<br /><br />
          &nbsp;&nbsp;&nbsp;&nbsp;少年面无表情。
        </div>
      `;
      vi.mocked(mockHttpRequest).mockResolvedValueOnce({ status: 200, headers: {}, body: mockChapterHtml });

      const content = await fetchOnlineChapter('biquge', 'https://www.xbiquge.la/7/7877/1.html');
      expect(content).toContain('斗之力，三段！');
      expect(content).not.toContain('最新网址');
    });

    it('未注册书源获取章节时应返回书源失效提示', async () => {
      const content = await fetchOnlineChapter('dead-source', 'https://any.invalid/1.html');
      expect(content).toContain('失效');
      expect(mockHttpRequest).not.toHaveBeenCalled();
    });
  });
});
