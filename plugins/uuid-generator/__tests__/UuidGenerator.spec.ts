// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { fasty } from '@/services/fasty-api';
import { mountWithI18n } from '@/utils/testUtils';
import UuidGenerator from '../UuidGenerator.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mountGen() {
  return mountWithI18n(UuidGenerator, {
    global: {
      provide: { pluginData: {} },
    },
  });
}

describe('uuidGenerator.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountGen();
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });

  it('默认生成 5 条合法 UUID 并居中卡片展示', async () => {
    const wrapper = mountGen();
    await flushPromises();
    const cards = wrapper.findAll('.uuid-card');
    expect(cards).toHaveLength(5);
    expect(wrapper.find('.uuid-list').classes()).not.toContain('single');
    for (const card of cards) expect(card.find('.uuid-value').text()).toMatch(UUID_RE);
    wrapper.unmount();
  });

  it('数量为 1 时使用单条居中样式', async () => {
    const wrapper = mountGen();
    await flushPromises();
    const input = wrapper.find('.ctrl-input');
    await input.setValue('1');
    await input.trigger('change');
    expect(wrapper.findAll('.uuid-card')).toHaveLength(1);
    expect(wrapper.find('.uuid-list').classes()).toContain('single');
    wrapper.unmount();
  });

  it('点击 UUID 卡片应复制该值并显示复制反馈', async () => {
    const write = vi.mocked(fasty.clipboard.write);
    write.mockClear();
    const wrapper = mountGen();
    await flushPromises();
    const first = wrapper.findAll('.uuid-card')[0];
    const value = first.find('.uuid-value').text();

    await first.trigger('click');
    expect(write).toHaveBeenCalledWith(value);
    expect(wrapper.findAll('.uuid-card')[0].classes()).toContain('copied');
    wrapper.unmount();
  });

  it('点击全部复制应写入所有 UUID', async () => {
    const write = vi.mocked(fasty.clipboard.write);
    write.mockClear();
    const wrapper = mountGen();
    await flushPromises();
    const all = wrapper.findAll('.uuid-value').map(n => n.text());
    // 工具栏第三个按钮为「全部复制」
    const buttons = wrapper.findAll('.tool-btn');
    await buttons[1].trigger('click');
    expect(write).toHaveBeenCalledWith(all.join('\n'));
    wrapper.unmount();
  });
});
