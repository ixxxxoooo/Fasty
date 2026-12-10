// @author ixxxxoooo
import type { UpdateState } from '@/services/tauri';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { resetAppUpdateState, useAppUpdate } from '../useAppUpdate';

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

/** 挂载一个使用 useAppUpdate 的宿主组件，返回其 API */
function mountHost() {
  let api!: ReturnType<typeof useAppUpdate>;
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useAppUpdate();
        return () => h('div');
      },
    }),
  );
  return { wrapper, api: () => api };
}

describe('useAppUpdate', () => {
  beforeEach(() => {
    resetAppUpdateState();
    vi.mocked(invoke).mockReset();
    vi.mocked(listen).mockClear();
  });

  it('挂载时读取后端状态并订阅 update-state 事件', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(stateOf({ phase: 'latest' }));
    const { api } = mountHost();
    await flushPromises();
    expect(invoke).toHaveBeenCalledWith('update_get_state');
    expect(api().state.value.phase).toBe('latest');
    expect(listen).toHaveBeenCalledWith('update-state', expect.any(Function));
  });

  it('收到事件后更新共享状态，working / hasUpdate 派生正确', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(stateOf({}));
    const { api } = mountHost();
    await flushPromises();
    const handler = vi.mocked(listen).mock.calls[0][1] as (e: { payload: UpdateState }) => void;
    handler({ payload: stateOf({ phase: 'downloading', version: '0.3.0', percent: 10 }) });
    expect(api().working.value).toBe(true);
    expect(api().hasUpdate.value).toBe(true);
    handler({ payload: stateOf({ phase: 'latest' }) });
    expect(api().hasUpdate.value).toBe(false);
  });

  it('卸载时取消订阅', async () => {
    const unlisten = vi.fn();
    vi.mocked(listen).mockResolvedValueOnce(unlisten);
    vi.mocked(invoke).mockResolvedValueOnce(stateOf({}));
    const { wrapper } = mountHost();
    await flushPromises();
    wrapper.unmount();
    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it('check 调用后端并采用返回状态', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(stateOf({}))
      .mockResolvedValueOnce(stateOf({ phase: 'found', version: '0.3.0' }));
    const { api } = mountHost();
    await flushPromises();
    await api().check();
    expect(invoke).toHaveBeenLastCalledWith('update_check');
    expect(api().state.value.phase).toBe('found');
  });

  it('调用失败时转为错误状态并带上阶段', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(stateOf({})).mockRejectedValueOnce(new Error('boom'));
    const { api } = mountHost();
    await flushPromises();
    await api().apply();
    expect(api().state.value.phase).toBe('error');
    expect(api().state.value.error_stage).toBe('install');
    expect(api().state.value.error).toBe('boom');
  });
});
