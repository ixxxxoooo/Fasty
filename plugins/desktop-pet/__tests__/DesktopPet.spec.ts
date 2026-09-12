// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import DesktopPet from '../DesktopPet.vue';

vi.mock('@/composables/usePluginWindow', () => ({
  getCurrent: () => ({
    label: 'desktop-pet',
    setAlwaysOnTop: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
    startDragging: vi.fn().mockResolvedValue(undefined),
  }),
  setAlwaysOnTop: vi.fn().mockResolvedValue(undefined),
}));

function mountPet() {
  return mountWithI18n(DesktopPet, {
    global: {
      provide: { pluginData: {} },
    },
  });
}

describe('desktopPet.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountPet();
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });

  it('应渲染瓦力风格机器人骨架（双筒眼 / 履带 / 手臂 / 头顶嫩芽）', async () => {
    const wrapper = mountPet();
    await flushPromises();
    expect(wrapper.find('.robot svg').exists()).toBe(true);
    expect(wrapper.findAll('.eye-open')).toHaveLength(2);
    expect(wrapper.findAll('.tread')).toHaveLength(2);
    expect(wrapper.find('.arm-left').exists()).toBe(true);
    expect(wrapper.find('.sprout').exists()).toBe(true);
    wrapper.unmount();
  });

  it('点击宠物应累计好感并进入开心情绪', async () => {
    const wrapper = mountPet();
    await flushPromises();
    expect(wrapper.find('.pet-stage').classes()).toContain('mood-idle');

    await wrapper.find('.pet-stage').trigger('click');
    expect(wrapper.find('.pet-stage').classes()).toContain('mood-happy');
    wrapper.unmount();
  });

  it('点击时有概率说出一句非空台词', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const wrapper = mountPet();
    await flushPromises();

    await wrapper.find('.pet-stage').trigger('click');
    const bubble = wrapper.find('.bubble');
    expect(bubble.classes()).toContain('speaking');
    expect(bubble.text().length).toBeGreaterThan(0);

    randomSpy.mockRestore();
    wrapper.unmount();
  });

  it('随机间隔到点后应自主执行动作并可能说话', async () => {
    vi.useFakeTimers();
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const wrapper = mountPet();
    // 先让 onMounted 的异步逻辑完成，使随机调度器注册定时器
    await vi.advanceTimersByTimeAsync(0);

    // 随机间隔下限为 6000ms，推进后应触发 dance 动作
    vi.advanceTimersByTime(6000);
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.pet-stage').classes()).toContain('mood-dance');
    expect(wrapper.find('.bubble').classes()).toContain('speaking');

    randomSpy.mockRestore();
    wrapper.unmount();
    vi.useRealTimers();
  });
});
