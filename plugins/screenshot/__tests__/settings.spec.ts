// @author ixxxxoooo
// 截图设置：保留天数必须真的触发裁剪（不能只是存下来）
import type { Ref } from 'vue';
import type { ScreenshotRecord } from '../types';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import { useScreenshotSettings } from '../composables/useScreenshotSettings';

const mock = vi.hoisted(() => ({
  databaseGet: vi.fn(),
  databasePut: vi.fn().mockResolvedValue(undefined),
  pruneHistory: vi.fn().mockResolvedValue(0),
  getHistory: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/services/fasty-api', () => ({
  createPluginDatabase: () => ({ get: mock.databaseGet, put: mock.databasePut }),
  fasty: {
    screenshot: {
      pruneHistory: mock.pruneHistory,
      getHistory: mock.getHistory,
      delete: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

function mountSettings() {
  const history = ref<ScreenshotRecord[]>([]) as Ref<ScreenshotRecord[]>;
  const previewRecord = ref<ScreenshotRecord | null>(null);
  const selectedIdx = ref(-1);
  let api!: ReturnType<typeof useScreenshotSettings>;
  mountWithI18n(
    {
      setup() {
        api = useScreenshotSettings({ history, previewRecord, selectedIdx });
        return () => null;
      },
    },
    { global: { provide: { pluginData: {} } } },
  );
  return { api, history, previewRecord, selectedIdx };
}

describe('useScreenshotSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.databaseGet.mockResolvedValue('30');
  });

  it('加载设置后按保留天数裁剪历史', async () => {
    const { api } = mountSettings();
    await api.loadSettings();
    expect(mock.pruneHistory).toHaveBeenCalledWith(30);
  });

  it('改保留天数会立刻裁剪并刷新列表', async () => {
    const { api, history } = mountSettings();
    mock.pruneHistory.mockResolvedValue(2);
    mock.getHistory.mockResolvedValue([
      { id: 'keep', path: '/tmp/a.png', thumbnail: '', width: 1, height: 1, created_at: '' },
    ]);
    api.historyDays.value = 7;

    await api.saveHistoryDays();

    expect(mock.databasePut).toHaveBeenCalledWith('history_days', '7');
    expect(mock.pruneHistory).toHaveBeenCalledWith(7);
    expect(history.value).toHaveLength(1);
    expect(history.value[0].id).toBe('keep');
  });

  it('没有清理掉任何记录时不重复拉取历史', async () => {
    const { api } = mountSettings();
    mock.pruneHistory.mockResolvedValue(0);
    await api.saveHistoryDays();
    expect(mock.getHistory).not.toHaveBeenCalled();
  });

  it('保留天数非法时跳过裁剪', async () => {
    const { api } = mountSettings();
    api.historyDays.value = 0;
    await api.pruneHistory();
    expect(mock.pruneHistory).not.toHaveBeenCalled();
  });

  it('裁剪失败只记日志不抛出', async () => {
    const { api } = mountSettings();
    mock.pruneHistory.mockRejectedValue(new Error('boom'));
    await expect(api.pruneHistory()).resolves.toBeUndefined();
    await flushPromises();
  });
});
