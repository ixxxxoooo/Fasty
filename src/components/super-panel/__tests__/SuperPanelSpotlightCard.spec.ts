// @author ixxxxoooo
// SuperPanelSpotlightCard 单元测试：验证语言识别卡片双翻译按钮（快速翻译与 AI 翻译）
import { describe, expect, it } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SuperPanelSpotlightCard from '../SuperPanelSpotlightCard.vue';

describe('superPanelSpotlightCard', () => {
  const mockTranslationPreview = {
    type: 'Translation' as const,
    source: 'db_clear_sync',
    detected_lang: 'en',
  };

  it('语言识别卡片中应同时渲染快速翻译按钮与 AI 翻译按钮', () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockTranslationPreview,
        selectedText: 'db_clear_sync',
        displaySnippet: 'db_clear_sync',
        targetLangLabel: '中文',
      },
    });

    const buttons = wrapper.findAll('.sp-pill-btn');
    expect(buttons.length).toBeGreaterThanOrEqual(2);

    const quickBtn = wrapper.find('.sp-pill-btn.primary');
    expect(quickBtn.exists()).toBe(true);
    expect(quickBtn.text()).toContain('翻译为中文');

    const aiBtn = wrapper.find('.sp-pill-btn.ai');
    expect(aiBtn.exists()).toBe(true);
    expect(aiBtn.text()).toContain('AI 翻译');
  });

  it('点击快速翻译按钮应触发 translate 事件', async () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockTranslationPreview,
        selectedText: 'db_clear_sync',
        displaySnippet: 'db_clear_sync',
        targetLangLabel: '中文',
      },
    });

    const quickBtn = wrapper.find('.sp-pill-btn.primary');
    await quickBtn.trigger('click');

    expect(wrapper.emitted('translate')).toBeTruthy();
    expect(wrapper.emitted('translate')!.length).toBe(1);
  });

  it('点击 AI 翻译按钮应触发 aiTranslate 事件', async () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockTranslationPreview,
        selectedText: 'db_clear_sync',
        displaySnippet: 'db_clear_sync',
        targetLangLabel: '中文',
      },
    });

    const aiBtn = wrapper.find('.sp-pill-btn.ai');
    await aiBtn.trigger('click');

    expect(wrapper.emitted('aiTranslate')).toBeTruthy();
    expect(wrapper.emitted('aiTranslate')!.length).toBe(1);
  });

  const mockDictionaryPreview = {
    type: 'Dictionary' as const,
    word: 'hello',
    phonetic: 'həˈləʊ',
    definition: 'int. 喂，你好\nn. 问候',
  };

  it('词典卡片应正确渲染单词、音标与释义', () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockDictionaryPreview,
        selectedText: 'hello',
        displaySnippet: 'hello',
        targetLangLabel: '中文',
      },
    });

    const dictCard = wrapper.find('.sp-card-dictionary');
    expect(dictCard.exists()).toBe(true);
    expect(dictCard.text()).toContain('hello');
    expect(dictCard.text()).toContain('/həˈləʊ/');
    expect(dictCard.text()).toContain('int. 喂，你好');
  });

  it('词典卡片点击打开词典按钮应触发 openDictionary 事件', async () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockDictionaryPreview,
        selectedText: 'hello',
        displaySnippet: 'hello',
        targetLangLabel: '中文',
      },
    });

    const openBtn = wrapper.find('.sp-card-actions button:last-child');
    expect(openBtn.exists()).toBe(true);
    await openBtn.trigger('click');

    expect(wrapper.emitted('openDictionary')).toBeTruthy();
    expect(wrapper.emitted('openDictionary')![0]).toEqual(['hello']);
  });

  it('词典卡片操作按钮应为纯图标（无冗余文本），且能正常触发 copy 与 aiTranslate 事件', async () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockDictionaryPreview,
        selectedText: 'hello',
        displaySnippet: 'hello',
        targetLangLabel: '中文',
      },
    });

    const actionBtns = wrapper.findAll('.sp-card-dictionary .sp-card-actions .sp-pill-btn');
    expect(actionBtns.length).toBe(3);

    // 验证前两个按钮去除了文字标签（纯图标）
    expect(actionBtns[0].text()).toBe('');
    expect(actionBtns[1].text()).toBe('');

    // 点击复制按钮
    await actionBtns[0].trigger('click');
    expect(wrapper.emitted('copy')).toBeTruthy();
    expect(wrapper.emitted('copy')![0]).toEqual(['int. 喂，你好\nn. 问候']);

    // 点击 AI 翻译按钮
    await actionBtns[1].trigger('click');
    expect(wrapper.emitted('aiTranslate')).toBeTruthy();
  });

  const mockJsonPreview = {
    type: 'Json' as const,
    formatted: '{\n  "name": "Fasty"\n}',
    line_count: 3,
  };

  it('jSON 卡片应展示标题、行数标签与格式化预览，复制为纯图标', async () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockJsonPreview,
        selectedText: '{"name":"Fasty"}',
        displaySnippet: '{"name":"Fasty"}',
        targetLangLabel: '中文',
      },
    });

    expect(wrapper.find('.sp-card-json').exists()).toBe(true);
    expect(wrapper.find('.sp-card-title').text()).toContain('JSON');
    expect(wrapper.find('.sp-lang-tag.json').text()).toContain('3');
    expect(wrapper.find('.sp-card-json-preview').text()).toContain('"name"');

    const copyBtn = wrapper.find('.sp-card-json .sp-pill-btn');
    expect(copyBtn.exists()).toBe(true);
    expect(copyBtn.text()).toBe('');
    await copyBtn.trigger('click');
    expect(wrapper.emitted('copy')![0]).toEqual(['{\n  "name": "Fasty"\n}']);
  });

  it('json 类型不应落入 generic 卡片（避免整段 JSON 当标题）', () => {
    const wrapper = mountWithI18n(SuperPanelSpotlightCard, {
      props: {
        primaryPreview: mockJsonPreview,
        selectedText: '{"name":"Fasty"}',
        displaySnippet: '{"name":"Fasty"}',
        targetLangLabel: '中文',
      },
    });

    expect(wrapper.find('.sp-card-generic').exists()).toBe(false);
    expect(wrapper.find('.sp-card-json').exists()).toBe(true);
  });
});
