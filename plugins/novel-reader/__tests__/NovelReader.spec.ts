import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { STORAGE_SAVE_DEBOUNCE_MS } from '@/utils/constants';
import { mountWithI18n } from '@/utils/testUtils';
import NovelReader from '../NovelReader.vue';

// Mock IndexedDB
const mockDbStore: Record<string, string> = {};
vi.mock('../storage/chapterDb', () => ({
  saveChapterContent: vi.fn(async (bookId: string, chapterId: number, content: string) => {
    mockDbStore[`${bookId}_${chapterId}`] = content;
  }),
  getChapterContent: vi.fn(async (bookId: string, chapterId: number) => {
    return mockDbStore[`${bookId}_${chapterId}`] || '默认章节正文内容';
  }),
  deleteBookChapters: vi.fn(async () => {}),
}));

describe('novelReader.vue 核心交互测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function mountNovelReader(initialData: Record<string, any> = {}) {
    const pluginData = reactive<Record<string, any>>(initialData);
    const wrapper = mountWithI18n(NovelReader, {
      global: {
        provide: {
          pluginData,
        },
      },
    });
    return { wrapper, pluginData };
  }

  it('书架初始为空时不应内置任何小说，应展示优雅空状态', async () => {
    const { wrapper, pluginData } = mountNovelReader({});
    await flushPromises();

    // 验证界面渲染了空状态
    expect(wrapper.find('.empty-state').exists()).toBe(true);
    expect(wrapper.text()).toContain('书架空空如也');
    expect(wrapper.text()).not.toContain('朝花夕拾');

    // 验证 pluginData 没有被塞入内置假书
    expect(pluginData.books?.length || 0).toBe(0);
  });

  it('分离窗口或重新进入时，能自动从 pluginData 恢复正在阅读的书籍与章节', async () => {
    const { wrapper } = mountNovelReader({
      activeBookId: 'b1',
      activeView: 'reader',
      books: [
        {
          id: 'b1',
          title: '遮天',
          author: '辰东',
          totalChapters: 10,
          chapters: [
            { id: 0, title: '第一章 冰冷与黑暗', wordCount: 2000 },
            { id: 1, title: '第二章 九龙拉棺', wordCount: 2500 },
          ],
          currentChapterIndex: 1,
          currentProgressPercent: 50,
          scrollProgress: 50,
          lastReadTime: 1000,
          sourceType: 'online',
        },
      ],
    });
    await flushPromises();

    // 应该瞬间处于阅读模式，且书名为《遮天》
    expect(wrapper.find('.reader-view').exists()).toBe(true);
    expect(wrapper.find('.reader-title').text()).toContain('遮天');
    expect(wrapper.text()).toContain('第二章 九龙拉棺');
  });

  it('书架搜索功能可快速筛选书名', async () => {
    const { wrapper } = mountNovelReader({
      books: [
        {
          id: 'b1',
          title: '三体：地球往事',
          author: '刘慈欣',
          totalChapters: 10,
          chapters: [],
          currentChapterIndex: 0,
          currentProgressPercent: 0,
          scrollProgress: 0,
          createTime: 1000,
          sourceType: 'local',
        },
        {
          id: 'b2',
          title: '红楼梦',
          author: '曹雪芹',
          totalChapters: 80,
          chapters: [],
          currentChapterIndex: 0,
          currentProgressPercent: 0,
          scrollProgress: 0,
          createTime: 2000,
          sourceType: 'local',
        },
      ],
    });
    await flushPromises();

    const searchInput = wrapper.find('.search-input');
    await searchInput.setValue('三体');
    await flushPromises();

    const cards = wrapper.findAll('.book-card');
    expect(cards.length).toBe(1);
    expect(cards[0].text()).toContain('三体');
    expect(cards[0].text()).not.toContain('红楼梦');
  });

  it('点击书籍卡片进入阅读器并持久化状态，点击返回按钮退回书架', async () => {
    const { wrapper, pluginData } = mountNovelReader({
      books: [
        {
          id: 'b1',
          title: '庆余年',
          author: '猫腻',
          totalChapters: 2,
          chapters: [
            { id: 0, title: '第一章 范慎', wordCount: 200 },
            { id: 1, title: '第二章 澹州', wordCount: 300 },
          ],
          currentChapterIndex: 0,
          currentProgressPercent: 0,
          scrollProgress: 0,
          createTime: 1000,
          sourceType: 'online',
        },
      ],
    });
    await flushPromises();

    // 点击书本卡片
    const bookCard = wrapper.find('.book-card');
    await bookCard.trigger('click');
    await flushPromises();

    // 验证渲染了 ReaderView 且 pluginData 记录了活跃阅读态
    expect(wrapper.find('.reader-view').exists()).toBe(true);
    expect(wrapper.find('.reader-title').text()).toContain('庆余年');
    expect(pluginData.activeBookId).toBe('b1');
    expect(pluginData.activeView).toBe('reader');

    // 点击返回书架按钮
    const backBtn = wrapper.find('.nav-back-btn');
    expect(backBtn.exists()).toBe(true);
    await backBtn.trigger('click');
    await flushPromises();

    // 应该退回书架，且 activeBookId 清理
    expect(wrapper.find('.bookshelf-view').exists()).toBe(true);
    expect(pluginData.activeBookId).toBeNull();
    expect(pluginData.activeView).toBe('bookshelf');
  });

  it('支持书籍置顶与移出书架', async () => {
    vi.useFakeTimers();
    const { wrapper, pluginData } = mountNovelReader({
      books: [
        {
          id: 'b1',
          title: '测试图书1',
          author: '作者1',
          totalChapters: 5,
          chapters: [],
          currentChapterIndex: 0,
          currentProgressPercent: 0,
          scrollProgress: 0,
          createTime: 2000,
          sourceType: 'local',
          isPinned: false,
        },
        {
          id: 'b2',
          title: '测试图书2',
          author: '作者2',
          totalChapters: 5,
          chapters: [],
          currentChapterIndex: 0,
          currentProgressPercent: 0,
          scrollProgress: 0,
          createTime: 1000,
          sourceType: 'local',
          isPinned: false,
        },
      ],
    });
    await flushPromises();

    // 找到第一张书本卡片（按排序为 b1，因为其 createTime 为 2000）的置顶按钮
    const pinBtn = wrapper.find('.hover-icon-btn');
    await pinBtn.trigger('click');
    await flushPromises();

    // 验证 b1 的 isPinned 状态更新为 true
    const targetBook = pluginData.books?.find((b: any) => b.id === 'b1');
    expect(targetBook?.isPinned).toBe(true);

    // 删除图书（books 数组替换经 debounce 同步至 pluginData）
    const deleteBtn = wrapper.find('.hover-icon-btn.danger');
    await deleteBtn.trigger('click');
    await vi.advanceTimersByTimeAsync(STORAGE_SAVE_DEBOUNCE_MS);
    await flushPromises();

    expect(pluginData.books?.length).toBe(1);
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });
});
