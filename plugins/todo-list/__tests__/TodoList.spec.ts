import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import TodoList from '../TodoList.vue';

/** Mock 插件 API */
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
  },
}));

/** Mock Tauri 事件（listen 返回取消函数） */
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

/** 挂载组件并提供 pluginData（与 PluginView 一致的 reactive 对象） */
function mountWith(initial?: Record<string, any>) {
  const pluginData = reactive<Record<string, any>>(initial ?? {});
  return {
    pluginData,
    wrapper: mountWithI18n(TodoList, {
      global: {
        provide: { pluginData },
      },
    }),
  };
}

/** 添加一条待办 */
async function addTask(wrapper: ReturnType<typeof mountWithI18n>, text = '测试任务') {
  await wrapper.find('.add-input').setValue(text);
  await wrapper.find('.add-btn').trigger('click');
  await flushPromises();
}

describe('todoList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** 空状态提示 */
  it('无数据时应显示空状态提示', () => {
    const { wrapper } = mountWith();
    expect(wrapper.find('.empty').exists()).toBe(true);
  });

  /** 添加待办后应渲染并持久化到 pluginData */
  it('添加待办后列表应出现且写入 pluginData', async () => {
    const { wrapper, pluginData } = mountWith();
    await addTask(wrapper, '买牛奶');

    expect(wrapper.text()).toContain('买牛奶');
    expect(Array.isArray(pluginData.items)).toBe(true);
    expect(pluginData.items[0].text).toBe('买牛奶');
  });

  /** 从 pluginData 恢复数据 */
  it('应从 pluginData 恢复已有待办', async () => {
    const { wrapper } = mountWith({
      items: [{ id: 'todo-1', text: '旧任务', done: false, priority: 0, group: '默认', createdAt: 1 }],
    });
    await flushPromises();
    expect(wrapper.text()).toContain('旧任务');
  });

  /** 切换完成状态 */
  it('点击勾选应切换完成状态并持久化', async () => {
    const { wrapper, pluginData } = mountWith();
    await addTask(wrapper, '完成任务');

    await wrapper.find('.check-btn').trigger('click');
    expect(pluginData.items[0].done).toBe(true);
    expect(wrapper.find('.item').classes()).toContain('done');
  });

  /** 删除待办 */
  it('点击删除应移除待办并持久化', async () => {
    const { wrapper, pluginData } = mountWith();
    await addTask(wrapper, '要删除的任务');

    await wrapper.find('.icon-btn.del').trigger('click');
    expect(pluginData.items.length).toBe(0);
  });

  /** 清除已完成 */
  it('清除已完成只删除已完成项', async () => {
    const { wrapper, pluginData } = mountWith({
      items: [
        { id: 'todo-1', text: '完成项', done: true, priority: 0, group: '默认', createdAt: 1 },
        { id: 'todo-2', text: '未完成项', done: false, priority: 0, group: '默认', createdAt: 2 },
      ],
    });
    await flushPromises();

    await wrapper.find('.clear-btn').trigger('click');
    expect(pluginData.items.length).toBe(1);
    expect(pluginData.items[0].text).toBe('未完成项');
  });
});
