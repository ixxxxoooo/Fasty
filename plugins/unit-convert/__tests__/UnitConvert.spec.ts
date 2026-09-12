// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import UnitConvert from '../UnitConvert.vue';

const mock = vi.hoisted(() => ({
  unitCatalog: vi.fn(),
  convertAll: vi.fn(),
  clipboardWrite: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    tools: { unitCatalog: mock.unitCatalog, convertAll: mock.convertAll },
    clipboard: { write: mock.clipboardWrite },
  },
}));

const CATALOG = [
  {
    id: 'length',
    name_zh: '长度',
    name_en: 'Length',
    units: [
      { id: 'm', name_zh: '米', name_en: 'Meter', symbol: 'm' },
      { id: 'cm', name_zh: '厘米', name_en: 'Centimeter', symbol: 'cm' },
    ],
  },
  {
    id: 'currency',
    name_zh: '货币',
    name_en: 'Currency',
    units: [
      { id: 'USD', name_zh: '美元', name_en: 'US Dollar', symbol: '$' },
      { id: 'CNY', name_zh: '人民币', name_en: 'Chinese Yuan', symbol: '¥' },
    ],
  },
];

const RESULT = {
  items: [
    { unit: 'm', name_zh: '米', name_en: 'Meter', symbol: 'm', value: 1, text: '1' },
    { unit: 'cm', name_zh: '厘米', name_en: 'Centimeter', symbol: 'cm', value: 100, text: '100' },
  ],
  updated_at: null,
  live: true,
};

function mountPlugin() {
  return mountWithI18n(UnitConvert, { global: { provide: { pluginData: {} } } });
}

describe('unitConvert.vue', () => {
  beforeEach(() => {
    localStorage.clear();
    mock.unitCatalog.mockResolvedValue(CATALOG);
    mock.convertAll.mockResolvedValue(RESULT);
    mock.clipboardWrite.mockClear();
  });

  it('组件能正常渲染并加载分类与结果', async () => {
    const wrapper = mountPlugin();
    await flushPromises();
    expect(wrapper.findAll('.tab')).toHaveLength(2);
    expect(wrapper.find('.from-card').exists()).toBe(true);
    expect(wrapper.find('.to-value').text()).toBe('100');
    expect(wrapper.findAll('.result-card')).toHaveLength(2);
    wrapper.unmount();
  });

  it('点击目标结果卡应复制对应数值', async () => {
    const wrapper = mountPlugin();
    await flushPromises();
    await wrapper.find('.to-card').trigger('click');
    expect(mock.clipboardWrite).toHaveBeenCalledWith('100');
    wrapper.unmount();
  });

  it('点击星标可收藏单位并置顶', async () => {
    const wrapper = mountPlugin();
    await flushPromises();
    const rows = wrapper.findAll('.result-card');
    await rows[1].find('.star-slot').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.result-card')[0].classes()).toContain('favorite');
    wrapper.unmount();
  });

  it('切换分类会拉取对应单位的换算', async () => {
    const wrapper = mountPlugin();
    await flushPromises();
    await wrapper.findAll('.tab')[1].trigger('click');
    await flushPromises();
    expect(mock.convertAll).toHaveBeenLastCalledWith('currency', 'USD', 1);
    wrapper.unmount();
  });

  it('点击设为目标可将单位切换到 To', async () => {
    const wrapper = mountPlugin();
    await flushPromises();
    // 当前 to 为 cm；将 m 设为目标
    const rows = wrapper.findAll('.result-card');
    const meterRow = rows.find((r) => {
      const name = r.find('.result-name').text();
      return name === 'Meter' || name === '米';
    });
    expect(meterRow).toBeTruthy();
    await meterRow!.find('.target-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.result-card.active .result-name').text()).toMatch(/米|Meter/);
    expect(wrapper.find('.to-value').text()).toBe('1');
    wrapper.unmount();
  });
});
