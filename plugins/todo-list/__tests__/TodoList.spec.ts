// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import type { TodoItem } from '../types';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import TodoList from '../TodoList.vue';
import { calcProgress, getRemindAt, groupItems, isReminderDue } from '../todoUtils';

const scheduleMock = vi.fn().mockResolvedValue(undefined);
const cancelMock = vi.fn().mockResolvedValue(undefined);
const onReminderFiredMock = vi.fn().mockResolvedValue(() => {});
const onNotificationClickMock = vi.fn().mockResolvedValue(() => {});

/** Mock 插件 API */
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
    onNotificationClick: (...args: unknown[]) => onNotificationClickMock(...args),
    onReminderFired: (...args: unknown[]) => onReminderFiredMock(...args),
    reminders: {
      schedule: (...args: unknown[]) => scheduleMock(...args),
      cancel: (...args: unknown[]) => cancelMock(...args),
      list: vi.fn().mockResolvedValue([]),
    },
  },
}));

/** 挂载组件并提供 pluginData */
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
  await wrapper.find('.composer-input').setValue(text);
  await wrapper.find('.composer-add').trigger('click');
  await flushPromises();
}

describe('todoList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('无数据时应显示空状态提示', () => {
    const { wrapper } = mountWith();
    expect(wrapper.find('.empty').exists()).toBe(true);
  });

  it('添加待办后列表应出现且写入 pluginData', async () => {
    const { wrapper, pluginData } = mountWith();
    await addTask(wrapper, '买牛奶');

    expect(wrapper.text()).toContain('买牛奶');
    expect(Array.isArray(pluginData.items)).toBe(true);
    expect(pluginData.items[0].text).toBe('买牛奶');
  });

  it('应从 pluginData 恢复已有待办', async () => {
    const { wrapper } = mountWith({
      items: [{ id: 'todo-1', text: '旧任务', done: false, priority: 0, group: '默认', createdAt: 1 }],
    });
    await flushPromises();
    expect(wrapper.text()).toContain('旧任务');
  });

  it('点击勾选应切换完成状态并持久化', async () => {
    const { wrapper, pluginData } = mountWith();
    await addTask(wrapper, '完成任务');

    await wrapper.find('.task-check').trigger('click');
    expect(pluginData.items[0].done).toBe(true);
    const doneNav = wrapper
      .findAll('.nav-item')
      .find(b => b.text().includes('已完成') || b.text().includes('Completed'));
    await doneNav!.trigger('click');
    await flushPromises();
    expect(wrapper.find('.task-card').classes()).toContain('done');
  });

  it('点击删除应移除待办并持久化', async () => {
    const { wrapper, pluginData } = mountWith();
    await addTask(wrapper, '要删除的任务');

    await wrapper.find('.icon-btn.del').trigger('click');
    expect(pluginData.items.length).toBe(0);
    expect(cancelMock).toHaveBeenCalled();
  });

  it('侧栏切换到已完成后应只显示已完成项', async () => {
    const { wrapper, pluginData } = mountWith({
      items: [
        { id: 'todo-1', text: '完成项', done: true, priority: 0, group: '默认', createdAt: 1 },
        { id: 'todo-2', text: '未完成项', done: false, priority: 0, group: '默认', createdAt: 2 },
      ],
    });
    await flushPromises();

    const doneNav = wrapper
      .findAll('.nav-item')
      .find(b => b.text().includes('已完成') || b.text().includes('Completed'));
    expect(doneNav).toBeTruthy();
    await doneNav!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('完成项');
    expect(wrapper.text()).not.toContain('未完成项');
    expect(pluginData.activeNav).toBe('done');
  });

  it('清除已完成只删除已完成项', async () => {
    const { wrapper, pluginData } = mountWith({
      items: [
        { id: 'todo-1', text: '完成项', done: true, priority: 0, group: '默认', createdAt: 1 },
        { id: 'todo-2', text: '未完成项', done: false, priority: 0, group: '默认', createdAt: 2 },
      ],
    });
    await flushPromises();

    const clearBtn = wrapper.findAll('.view-btn').find((b) => {
      const title = b.attributes('title') || '';
      return title.includes('清除') || title.includes('Clear');
    });
    expect(clearBtn).toBeTruthy();
    await clearBtn!.trigger('click');
    await flushPromises();
    expect(pluginData.items.length).toBe(1);
    expect(pluginData.items[0].text).toBe('未完成项');
  });

  it('搜索应过滤待办文本', async () => {
    const { wrapper } = mountWith({
      items: [
        { id: 'todo-1', text: '买牛奶', done: false, priority: 0, group: '默认', createdAt: 1 },
        { id: 'todo-2', text: '写代码', done: false, priority: 0, group: '默认', createdAt: 2 },
      ],
    });
    await flushPromises();
    await wrapper.find('.search-input').setValue('牛奶');
    await flushPromises();
    expect(wrapper.text()).toContain('买牛奶');
    expect(wrapper.text()).not.toContain('写代码');
  });

  it('可切换到看板视图', async () => {
    const { wrapper, pluginData } = mountWith({
      items: [{ id: 'todo-1', text: '任务A', done: false, priority: 0, group: '默认', createdAt: 1 }],
    });
    await flushPromises();
    const boardBtn = wrapper
      .findAll('.view-btn')
      .find(b => b.attributes('title')?.includes('看板') || b.attributes('title')?.includes('Board'));
    expect(boardBtn).toBeTruthy();
    await boardBtn!.trigger('click');
    await flushPromises();
    expect(wrapper.find('.todo-board').exists()).toBe(true);
    expect(pluginData.viewMode).toBe('board');
  });

  it('设置提醒时应调用系统 reminders.schedule', async () => {
    const { wrapper, pluginData } = mountWith({
      items: [{ id: 'todo-1', text: '提醒我', done: false, priority: 0, group: '默认', createdAt: 1 }],
    });
    await flushPromises();
    await wrapper.find('.icon-btn').trigger('click');
    await flushPromises();
    const preset = wrapper.findAll('.due-preset-btn').find(b => b.text().includes('30') || b.text().includes('30'));
    expect(preset).toBeTruthy();
    await preset!.trigger('click');
    await flushPromises();
    expect(scheduleMock).toHaveBeenCalled();
    expect(pluginData.items[0].dueAt).toBeTypeOf('number');
  });
});

describe('todoUtils', () => {
  it('getRemindAt 应优先使用 remindAt，否则按 dueAt - remindBeforeMs', () => {
    const base: TodoItem = {
      id: '1',
      text: 't',
      done: false,
      priority: 0,
      group: '默认',
      createdAt: 1,
      dueAt: 10_000,
      remindBeforeMs: 1000,
    };
    expect(getRemindAt(base)).toBe(9000);
    expect(getRemindAt({ ...base, remindAt: 8000 })).toBe(8000);
  });

  it('isReminderDue 在提醒时刻到达且未提醒时为 true', () => {
    const item: TodoItem = {
      id: '1',
      text: 't',
      done: false,
      priority: 0,
      group: '默认',
      createdAt: 1,
      dueAt: Date.now() - 1000,
      reminded: false,
    };
    expect(isReminderDue(item)).toBe(true);
    expect(isReminderDue({ ...item, reminded: true })).toBe(false);
    expect(isReminderDue({ ...item, done: true })).toBe(false);
  });

  it('groupItems 使用 Map 且可容纳特殊分组名', () => {
    const list: TodoItem[] = [
      { id: '1', text: 'a', done: false, priority: 0, group: '__proto__', createdAt: 1 },
      { id: '2', text: 'b', done: false, priority: 0, group: '__proto__', createdAt: 2 },
    ];
    const map = groupItems(list);
    expect(map.get('__proto__')?.length).toBe(2);
  });

  it('calcProgress 计算完成百分比', () => {
    expect(calcProgress(0, 0)).toBe(0);
    expect(calcProgress(1, 4)).toBe(25);
    expect(calcProgress(2, 2)).toBe(100);
  });
});
