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

  it('默认生成 5 条合法 UUID', async () => {
    const wrapper = mountGen();
    await flushPromises();
    const items = wrapper.findAll('.pl-item');
    expect(items).toHaveLength(5);
    for (const item of items) expect(item.find('code').text()).toMatch(UUID_RE);
    wrapper.unmount();
  });

  it('切换数量分段后重新生成对应条数', async () => {
    const wrapper = mountGen();
    await flushPromises();
    const segs = wrapper.findAll('.pl-seg button');
    await segs[0].trigger('click');
    expect(wrapper.findAll('.pl-item')).toHaveLength(1);
    await segs[3].trigger('click');
    expect(wrapper.findAll('.pl-item')).toHaveLength(20);
    wrapper.unmount();
  });

  it('大写与去连字符开关仅改变展示，不重新生成', async () => {
    const wrapper = mountGen();
    await flushPromises();
    const before = wrapper.findAll('.pl-item code').map(n => n.text());
    const switches = wrapper.findAll('.app-switch input');
    await switches[0].setValue(true);
    await switches[1].setValue(true);
    const after = wrapper.findAll('.pl-item code').map(n => n.text());
    expect(after).toEqual(before.map(v => v.replace(/-/g, '').toUpperCase()));
    wrapper.unmount();
  });

  it('点击行内复制按钮应复制该值并显示反馈', async () => {
    const write = vi.mocked(fasty.clipboard.write);
    write.mockClear();
    const wrapper = mountGen();
    await flushPromises();
    const first = wrapper.findAll('.pl-item')[0];
    const value = first.find('code').text();
    await first.find('.pl-ibtn').trigger('click');
    expect(write).toHaveBeenCalledWith(value);
    expect(wrapper.findAll('.pl-item')[0].find('.pl-ibtn').classes()).toContain('ok');
    wrapper.unmount();
  });

  it('复制全部应写入所有 UUID', async () => {
    const write = vi.mocked(fasty.clipboard.write);
    write.mockClear();
    const wrapper = mountGen();
    await flushPromises();
    const all = wrapper.findAll('.pl-item code').map(n => n.text());
    const buttons = wrapper.findAll('.pl-toolbar .pl-btn');
    await buttons[1].trigger('click');
    expect(write).toHaveBeenCalledWith(all.join('\n'));
    wrapper.unmount();
  });
});
