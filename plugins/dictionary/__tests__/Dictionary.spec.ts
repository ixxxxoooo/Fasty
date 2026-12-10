// @author ixxxxoooo
// 简明英汉词典插件测试（主从分栏、模糊搜索、中文反查与键盘导航）
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import Dictionary from '../Dictionary.vue';

const mockPush = vi.fn();
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: mockPush }),
}));

const { dictSearchMock, httpRequestMock } = vi.hoisted(() => ({
  dictSearchMock: vi.fn(),
  httpRequestMock: vi.fn(),
}));

async function dictSearchImpl(query: string) {
  const q = query.trim().toLowerCase();
  if (q === 'hello') {
    return [
      {
        word: 'hello',
        phonetic: 'həˈləʊ',
        definition: 'int. 喂，你好\nn. 问候',
      },
    ];
  }
  if (q === 'ran') {
    return [
      {
        word: 'run',
        phonetic: 'rʌn',
        definition: 'v. 跑，奔跑\nn. 跑步',
      },
    ];
  }
  if (q === 'prog') {
    return [
      {
        word: 'program',
        phonetic: 'ˈprəʊɡræm',
        definition: 'n. 程序，节目\nv. 编程',
      },
      {
        word: 'progress',
        phonetic: 'ˈprəʊɡres',
        definition: 'n. 进步，发展\nv. 前进',
      },
    ];
  }
  if (q === '苹果') {
    return [
      {
        word: 'apple',
        phonetic: 'ˈæpl',
        definition: 'n. 苹果, 家伙',
      },
      {
        word: 'cider',
        phonetic: 'ˈsaɪdə',
        definition: 'n. 苹果汁, 苹果酒',
      },
    ];
  }
  return [];
}

dictSearchMock.mockImplementation(dictSearchImpl);

vi.mock('@/services/fasty-api', () => ({
  createPluginDatabase: () => ({
    get: vi.fn().mockResolvedValue(null),
    put: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  }),
  fasty: {
    httpRequest: (...args: unknown[]) => httpRequestMock(...args),
    tools: {
      dictSearch: (...args: unknown[]) => dictSearchMock(...args),
    },
  },
}));

describe('dictionary.vue', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    // 默认在线接口不可用 → 仅离线结果（降级路径）
    httpRequestMock.mockRejectedValue(new Error('offline'));
  });

  it('初始无输入且无历史时，展示欢迎状态', async () => {
    const wrapper = mountWithI18n(Dictionary, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    expect(wrapper.find('.dict-welcome-state').exists()).toBe(true);
    expect(wrapper.find('.welcome-title').text()).toBe('简明词典');
    wrapper.unmount();
  });

  it('输入英文前缀能进行模糊搜索并展示候选列表与右侧详情', async () => {
    const wrapper = mountWithI18n(Dictionary, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const input = wrapper.find('.dict-search-input');
    await input.setValue('prog');
    await new Promise(r => setTimeout(r, 60));
    await flushPromises();

    // 左侧候选列表
    const candidateItems = wrapper.findAll('.dict-candidate-item');
    expect(candidateItems.length).toBe(2);
    expect(candidateItems[0].text()).toContain('program');
    expect(candidateItems[1].text()).toContain('progress');

    // 默认高亮第一项，右侧展示详情
    expect(candidateItems[0].classes()).toContain('is-selected');
    const detailHeader = wrapper.find('.dict-word-header');
    expect(detailHeader.text()).toContain('program');
    expect(detailHeader.text()).toContain('/ˈprəʊɡræm/');

    wrapper.unmount();
  });

  it('输入中文时能进行汉英反向查询并显示反查模式徽章', async () => {
    const wrapper = mountWithI18n(Dictionary, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const input = wrapper.find('.dict-search-input');
    await input.setValue('苹果');
    await new Promise(r => setTimeout(r, 60));
    await flushPromises();

    // 徽章模式显示汉英反查
    const badge = wrapper.find('.dict-mode-badge.chinese');
    expect(badge.exists()).toBe(true);
    expect(badge.text()).toContain('汉英反查模式');

    // 候选列表排第一的是 apple
    const candidateItems = wrapper.findAll('.dict-candidate-item');
    expect(candidateItems.length).toBe(2);
    expect(candidateItems[0].text()).toContain('apple');

    // 右侧卡片显示 apple
    expect(wrapper.find('.dict-word-text').text()).toBe('apple');
    wrapper.unmount();
  });

  it('键盘方向键可切换左侧选中的条目并更新右侧详情', async () => {
    const wrapper = mountWithI18n(Dictionary, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const input = wrapper.find('.dict-search-input');
    await input.setValue('prog');
    await new Promise(r => setTimeout(r, 60));
    await flushPromises();

    // 初始第 0 项选中 (program)
    expect(wrapper.find('.dict-word-text').text()).toBe('program');

    // 按下向下方向键
    await input.trigger('keydown', { key: 'ArrowDown' });
    await flushPromises();

    // 当前选中项变为第 1 项 (progress)
    const candidateItems = wrapper.findAll('.dict-candidate-item');
    expect(candidateItems[1].classes()).toContain('is-selected');
    expect(wrapper.find('.dict-word-text').text()).toBe('progress');

    wrapper.unmount();
  });

  it('查询不存在的词汇时展示未找到提示并支持跳转翻译', async () => {
    const wrapper = mountWithI18n(Dictionary, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const input = wrapper.find('.dict-search-input');
    await input.setValue('nonexistentword123');
    await new Promise(r => setTimeout(r, 60));
    await flushPromises();

    const emptyState = wrapper.find('.dict-empty-state');
    expect(emptyState.exists()).toBe(true);
    expect(emptyState.text()).toContain('未找到该单词的本地释义');

    const transferBtn = wrapper.find('.dict-transfer-btn');
    await transferBtn.trigger('click');
    expect(mockPush).toHaveBeenCalledWith({
      path: '/plugin/translator',
      query: {
        text: 'nonexistentword123',
        initialContent: 'nonexistentword123',
      },
    });
    wrapper.unmount();
  });

  it('搜索成功后保存历史记录，并支持点击回填与清空', async () => {
    const wrapper = mountWithI18n(Dictionary, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const input = wrapper.find('.dict-search-input');
    await input.setValue('hello');
    await new Promise(r => setTimeout(r, 60));
    await flushPromises();

    // 点击该条目记录历史
    const candidate = wrapper.find('.dict-candidate-item');
    await candidate.trigger('click');
    await flushPromises();

    // 清空搜索框
    const clearBtn = wrapper.find('.dict-clear-btn');
    await clearBtn.trigger('click');
    await flushPromises();

    // 左侧面板应展示最近历史
    const historyPanel = wrapper.find('.dict-history-panel');
    expect(historyPanel.exists()).toBe(true);
    expect(historyPanel.text()).toContain('hello');

    // 清空历史
    const clearHistoryBtn = wrapper.find('.clear-history-btn');
    await clearHistoryBtn.trigger('click');
    await flushPromises();

    expect(wrapper.find('.dict-history-panel').exists()).toBe(false);
    wrapper.unmount();
  });

  it('在线增强：离线命中后加载有道详情，并按标签页展示', async () => {
    httpRequestMock.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        ec: { word: { trs: [{ pos: 'v.', tran: '跑，奔跑' }] }, exam_type: ['CET4'] },
        blng_sents_part: {
          'sentence-pair': [{ 'sentence-eng': 'Let her <b>run</b>.', 'sentence-translation': '让她跑。' }],
        },
      }),
    });
    const wrapper = mountWithI18n(Dictionary, { global: { provide: { pluginData: {} } } });
    await flushPromises();
    await wrapper.find('.dict-search-input').setValue('ran');
    await new Promise(r => setTimeout(r, 400));
    await flushPromises();

    expect(wrapper.find('.dict-online').exists()).toBe(true);
    const tabs = wrapper.findAll('.dict-online-tab');
    expect(tabs.length).toBe(2);
    expect(wrapper.find('.dict-online-chip.exam').text()).toBe('CET4');
    await tabs[1].trigger('click');
    expect(wrapper.find('.dict-online-card').text()).toContain('让她跑');
    wrapper.unmount();
  });

  it('在线增强：关闭开关后不请求有道，且持久化', async () => {
    const wrapper = mountWithI18n(Dictionary, { global: { provide: { pluginData: {} } } });
    await flushPromises();
    await wrapper.find('.dict-online-toggle').trigger('click');
    expect(localStorage.getItem('fasty_dictionary_online')).toBe('false');
    await wrapper.find('.dict-search-input').setValue('ran');
    await new Promise(r => setTimeout(r, 400));
    await flushPromises();
    expect(httpRequestMock).not.toHaveBeenCalled();
    expect(wrapper.find('.dict-online').exists()).toBe(false);
    wrapper.unmount();
  });

  it('在线增强：离线无结果时用有道联想补充候选', async () => {
    httpRequestMock.mockImplementation(async (opts: { url: string }) => {
      if (opts.url.includes('/suggest')) {
        return {
          status: 200,
          body: JSON.stringify({ data: { entries: [{ entry: 'serene', explain: 'adj. 平静的' }] } }),
        };
      }
      return { status: 200, body: '{}' };
    });
    const wrapper = mountWithI18n(Dictionary, { global: { provide: { pluginData: {} } } });
    await flushPromises();
    await wrapper.find('.dict-search-input').setValue('seren');
    await new Promise(r => setTimeout(r, 400));
    await flushPromises();
    expect(wrapper.findAll('.dict-candidate-item').length).toBe(1);
    expect(wrapper.find('.dict-candidate-item').text()).toContain('serene');
    wrapper.unmount();
  });
});
