// @author ixxxxoooo
import type { UpdateState } from '@/services/tauri';
import { invoke } from '@tauri-apps/api/core';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppUpdateState } from '@/composables/useAppUpdate';
import UpdateRow from '../UpdateRow.vue';

function stateOf(partial: Partial<UpdateState>): UpdateState {
  return {
    phase: 'idle',
    current_version: '0.2.0',
    version: null,
    notes: null,
    percent: 0,
    error: null,
    error_stage: null,
    ...partial,
  };
}

async function mountRow(initial: UpdateState) {
  vi.mocked(invoke).mockResolvedValueOnce(initial);
  const wrapper = mount(UpdateRow, {
    global: { mocks: { $t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${JSON.stringify(p)}` : k) } },
  });
  await flushPromises();
  return wrapper;
}

describe('updateRow', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetAppUpdateState();
    vi.mocked(invoke).mockReset();
  });

  it('空闲时点击按钮触发检查更新', async () => {
    const wrapper = await mountRow(stateOf({}));
    vi.mocked(invoke).mockResolvedValueOnce(stateOf({ phase: 'latest' }));
    await wrapper.find('button').trigger('click');
    await flushPromises();
    expect(invoke).toHaveBeenLastCalledWith('update_check');
    expect(wrapper.text()).toContain('settings.about.upToDate');
  });

  it('发现新版本且未自动下载时，按钮触发下载并展示更新说明', async () => {
    const wrapper = await mountRow(stateOf({ phase: 'found', version: '0.3.0', notes: '修复A;新增B' }));
    expect(wrapper.findAll('.update-notes li').map(li => li.text())).toEqual(['修复A', '新增B']);
    vi.mocked(invoke).mockResolvedValueOnce(stateOf({ phase: 'ready', version: '0.3.0' }));
    await wrapper.find('button').trigger('click');
    await flushPromises();
    expect(invoke).toHaveBeenLastCalledWith('update_download');
  });

  it('已就绪时按钮触发重启更新', async () => {
    const wrapper = await mountRow(stateOf({ phase: 'ready', version: '0.3.0' }));
    vi.mocked(invoke).mockResolvedValueOnce(undefined);
    await wrapper.find('button').trigger('click');
    expect(invoke).toHaveBeenLastCalledWith('update_apply');
  });

  it('下载中按钮禁用', async () => {
    const wrapper = await mountRow(stateOf({ phase: 'downloading', version: '0.3.0', percent: 30 }));
    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
  });

  it('出错时展示错误详情', async () => {
    const wrapper = await mountRow(stateOf({ phase: 'error', error_stage: 'download', error: 'HTTP 404' }));
    expect(wrapper.text()).toContain('HTTP 404');
    expect(wrapper.text()).toContain('settings.about.retry');
  });
});
