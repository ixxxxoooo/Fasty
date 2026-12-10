// @author ixxxxoooo
import type { UpdatePhase, UpdateState } from '@/services/tauri';
import { describe, expect, it } from 'vitest';
import { describeUpdate, splitNotes } from '../updateStatusUtils';

function stateOf(phase: UpdatePhase, extra: Partial<UpdateState> = {}): UpdateState {
  return {
    phase,
    current_version: '0.2.0',
    version: '0.3.0',
    notes: null,
    percent: 42,
    error: null,
    error_stage: null,
    ...extra,
  };
}

describe('describeUpdate', () => {
  it('空闲 / 已是最新：主按钮为检查更新', () => {
    expect(describeUpdate(stateOf('idle')).action).toBe('check');
    const latest = describeUpdate(stateOf('latest'));
    expect(latest.messageKey).toBe('settings.about.upToDate');
    expect(latest.action).toBe('check');
  });

  it('检查中 / 下载中 / 校验中 / 解包中：按钮禁用', () => {
    for (const phase of ['checking', 'downloading', 'verifying', 'unpacking'] as const)
      expect(describeUpdate(stateOf(phase)).action).toBe('none');
  });

  it('发现新版本：提供下载并安装，并带上版本号', () => {
    const view = describeUpdate(stateOf('found'));
    expect(view.action).toBe('download');
    expect(view.params.version).toBe('0.3.0');
  });

  it('下载中带进度百分比', () => {
    expect(describeUpdate(stateOf('downloading')).params.percent).toBe(42);
  });

  it('已就绪：主按钮为重启更新', () => {
    const view = describeUpdate(stateOf('ready'));
    expect(view.action).toBe('apply');
    expect(view.buttonKey).toBe('settings.about.restartUpdate');
  });

  it('出错：按阶段选择文案，按钮为重试', () => {
    const view = describeUpdate(stateOf('error', { error_stage: 'verify', error: 'x' }));
    expect(view.isError).toBe(true);
    expect(view.messageKey).toBe('settings.about.errVerify');
    expect(view.action).toBe('check');
  });

  it('出错但阶段未知时退回检查失败文案', () => {
    expect(describeUpdate(stateOf('error')).messageKey).toBe('settings.about.errCheck');
  });
});

describe('splitNotes', () => {
  it('按分号 / 换行拆分并去空', () => {
    expect(splitNotes('a; b；\n c;;')).toEqual(['a', 'b', 'c']);
  });
  it('null 返回空数组', () => {
    expect(splitNotes(null)).toEqual([]);
  });
});
