// @author ixxxxoooo
// SuperPanelMicroActions 单元测试：验证移除了微动作胶囊栏并支持内联翻译引擎互切
import { describe, expect, it } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SuperPanelMicroActions from '../SuperPanelMicroActions.vue';

describe('superPanelMicroActions', () => {
  it('不应渲染任何微动作胶囊栏（AI总结、润色、二维码、AA等已被移除）', () => {
    const wrapper = mountWithI18n(SuperPanelMicroActions, {
      props: {
        inlineAction: null,
      },
    });

    expect(wrapper.find('.sp-micro-actions').exists()).toBe(false);
    expect(wrapper.find('.sp-micro-chip').exists()).toBe(false);
    expect(wrapper.find('.sp-qr-wrapper').exists()).toBe(false);
    expect(wrapper.find('.sp-inline-card').exists()).toBe(false);
  });

  it('快速翻译卡片中应提供「AI 翻译」切换按钮，点击发射 switchTranslateEngine(ai)', async () => {
    const wrapper = mountWithI18n(SuperPanelMicroActions, {
      props: {
        inlineAction: {
          type: 'translate',
          title: '翻译',
          content: '数据库清除同步',
          isLoading: false,
          engine: 'quick',
        },
      },
    });

    expect(wrapper.find('.sp-inline-card').exists()).toBe(true);
    expect(wrapper.text()).toContain('数据库清除同步');

    const switchBtn = wrapper.find('.sp-mini-btn.ai-switch');
    expect(switchBtn.exists()).toBe(true);
    expect(switchBtn.text()).toContain('AI 翻译');

    await switchBtn.trigger('click');
    expect(wrapper.emitted('switchTranslateEngine')).toBeTruthy();
    expect(wrapper.emitted('switchTranslateEngine')![0]).toEqual(['ai']);
  });

  it('aI 翻译卡片中应提供「快速翻译」切换按钮，点击发射 switchTranslateEngine(quick)', async () => {
    const wrapper = mountWithI18n(SuperPanelMicroActions, {
      props: {
        inlineAction: {
          type: 'translate',
          title: 'AI 翻译',
          content: '同步清除数据库',
          isLoading: false,
          engine: 'ai',
        },
      },
    });

    expect(wrapper.find('.sp-inline-card').exists()).toBe(true);
    expect(wrapper.text()).toContain('同步清除数据库');

    // 快速翻译切换按钮
    const btns = wrapper.findAll('.sp-mini-btn');
    const switchBackBtn = btns.find(b => b.text().includes('快速翻译') || b.text().includes('快速'));
    expect(switchBackBtn).toBeDefined();

    await switchBackBtn!.trigger('click');
    expect(wrapper.emitted('switchTranslateEngine')).toBeTruthy();
    expect(wrapper.emitted('switchTranslateEngine')![0]).toEqual(['quick']);
  });
});
