// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import WordCounter from '../WordCounter.vue';
import { analyzeText, formatDuration, generateReport } from '../wordCounterUtils';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: {
      getHistory: vi.fn().mockResolvedValue([{ type: 'text', content: '剪贴板模拟测试文本 123' }]),
      write: vi.fn().mockResolvedValue(true),
    },
  },
}));

describe('wordCounterUtils 算法单元测试', () => {
  it('空文本应返回全 0 指标', () => {
    const res = analyzeText('');
    expect(res.chars).toBe(0);
    expect(res.words).toBe(0);
    expect(res.cnChars).toBe(0);
    expect(res.enWords).toBe(0);
    expect(res.lines).toBe(0);
  });

  it('纯中文统计分析测试', () => {
    const text = '测试中文字数统计。一共十二个汉字。';
    const res = analyzeText(text);
    expect(res.cnChars).toBe(15);
    expect(res.enWords).toBe(0);
    expect(res.words).toBe(15);
    expect(res.punctuations).toBe(2);
    expect(res.lines).toBe(1);
    expect(res.paragraphs).toBe(1);
  });

  it('英文单词与标点统计分析测试', () => {
    const text = 'Hello world, this is a test!';
    const res = analyzeText(text);
    expect(res.enWords).toBe(6);
    expect(res.cnChars).toBe(0);
    expect(res.words).toBe(6);
    expect(res.punctuations).toBe(2); // , and !
  });

  it('中英混合与数字统计测试', () => {
    const text = 'Fasty 2026 效率工具平台！\n\n高效且专注。';
    const res = analyzeText(text);
    expect(res.enWords).toBe(1); // Fasty
    expect(res.cnChars).toBe(11); // 效率工具平台高效且专注
    expect(res.words).toBe(12);
    expect(res.numbers).toBe(4); // 2026
    expect(res.paragraphs).toBe(2);
    expect(res.lines).toBe(3);
  });

  it('耗时格式化测试', () => {
    expect(formatDuration(0).text).toBe('0 秒');
    expect(formatDuration(45).text).toBe('45 秒');
    expect(formatDuration(120).text).toBe('2 分钟');
    expect(formatDuration(135).text).toBe('2 分 15 秒');
  });

  it('报告生成测试', () => {
    const res = analyzeText('报告测试文本');
    const report = generateReport(res, '测试报告');
    expect(report).toContain('测试报告');
    expect(report).toContain('中文字数 (CN)');
    expect(report).toContain('Powered by Fasty');
  });
});

describe('wordCounter.vue 内置组件交互测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('组件挂载并能填入示例、粘贴与清空', async () => {
    const wrapper = mountWithI18n(WordCounter, {
      global: {
        provide: {
          pluginData: {},
          initialContent: { value: '' },
        },
      },
    });
    await flushPromises();

    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.wc-brand-title').text()).toBe('字数统计');

    // 点击示例按钮
    const sampleBtn = wrapper.findAll('.wc-btn').find(b => b.text().includes('示例'));
    expect(sampleBtn).toBeDefined();
    await sampleBtn?.trigger('click');
    await flushPromises();

    // 文本区有内容
    const textarea = wrapper.find<HTMLTextAreaElement>('.wc-textarea');
    expect(textarea.element.value).toContain('Fasty');

    // 核心卡片数值大于 0
    expect(wrapper.find('.wc-tile-value').text()).not.toBe('0');

    // 点击清空
    const clearBtn = wrapper.findAll('.wc-btn').find(b => b.text().includes('清空'));
    await clearBtn?.trigger('click');
    await flushPromises();
    expect(textarea.element.value).toBe('');

    // 点击粘贴
    const pasteBtn = wrapper.findAll('.wc-btn').find(b => b.text().includes('粘贴'));
    await pasteBtn?.trigger('click');
    await flushPromises();
    expect(textarea.element.value).toContain('剪贴板模拟测试文本');

    wrapper.unmount();
  });
});
