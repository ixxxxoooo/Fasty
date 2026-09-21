// @author ixxxxoooo
// 截图插件：捕获与原地标注流程回归
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import { useScreenshotCapture } from '../composables/useScreenshotCapture';

const mock = vi.hoisted(() => ({
  hide: vi.fn().mockResolvedValue(undefined),
  show: vi.fn().mockResolvedValue(undefined),
  isVisible: vi.fn().mockResolvedValue(false),
  captureArea: vi.fn(),
  captureFullscreen: vi.fn(),
  captureWindow: vi.fn(),
  annotateImage: vi.fn(),
}));

vi.mock('@/composables/usePluginWindow', () => ({
  getCurrent: () => ({
    hide: mock.hide,
    show: mock.show,
    isVisible: mock.isVisible,
  }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    screenshot: {
      captureArea: mock.captureArea,
      captureFullscreen: mock.captureFullscreen,
      captureWindow: mock.captureWindow,
      annotateImage: mock.annotateImage,
    },
    pinImage: vi.fn().mockResolvedValue('pin-1'),
    image: { convert: vi.fn().mockResolvedValue('out.jpg') },
  },
}));

const record = { id: 'r1', path: '/tmp/a.png', thumbnail: '', width: 10, height: 20, created_at: '' };

/** composable 里用了 useI18n，必须挂在组件里取 */
function harness(options: { loadHistory: () => Promise<void> }) {
  let api!: ReturnType<typeof useScreenshotCapture>;
  mountWithI18n(
    {
      setup() {
        api = useScreenshotCapture(options);
        return () => null;
      },
    },
    { global: { provide: { pluginData: {} } } },
  );
  return api;
}

describe('useScreenshotCapture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.captureArea.mockResolvedValue({ path: '/tmp/a.png', width: 10, height: 20 });
    mock.annotateImage.mockResolvedValue('/tmp/a.png');
  });

  it('捕获时隐藏窗口并带上 present 走浮窗交付', async () => {
    const loadHistory = vi.fn().mockResolvedValue(undefined);
    const api = harness({ loadHistory });

    await api.doCapture('area');

    expect(mock.hide).toHaveBeenCalled();
    expect(mock.captureArea).toHaveBeenCalledWith(true);
    expect(loadHistory).toHaveBeenCalled();
    expect(api.isCapturing.value).toBe(false);
  });

  it('捕获失败会恢复窗口显示且不抛错', async () => {
    mock.captureArea.mockRejectedValue(new Error('用户取消截图'));
    const api = harness({ loadHistory: vi.fn().mockResolvedValue(undefined) });

    await api.doCapture('area');

    expect(mock.show).toHaveBeenCalled();
    expect(api.isCapturing.value).toBe(false);
  });

  it('原地标注成功后写回同一路径并刷新历史', async () => {
    const loadHistory = vi.fn().mockResolvedValue(undefined);
    const api = harness({ loadHistory });

    await api.annotateRecord(record);

    expect(mock.annotateImage).toHaveBeenCalledWith(record.path, record.path);
    expect(loadHistory).toHaveBeenCalled();
    // 遮罩期间隐藏宿主窗口，结束后恢复
    expect(mock.hide).toHaveBeenCalled();
    expect(mock.show).toHaveBeenCalled();
    expect(api.isAnnotating.value).toBe(false);
  });

  it('原地标注取消（返回 null）不刷新历史', async () => {
    mock.annotateImage.mockResolvedValue(null);
    const loadHistory = vi.fn().mockResolvedValue(undefined);
    const api = harness({ loadHistory });

    await api.annotateRecord(record);

    expect(loadHistory).not.toHaveBeenCalled();
    expect(api.isAnnotating.value).toBe(false);
  });

  it('标注进行中拒绝重复进入', async () => {
    let release!: (value: string) => void;
    mock.annotateImage.mockReturnValue(
      new Promise<string>((resolve) => {
        release = resolve;
      }),
    );
    const api = harness({ loadHistory: vi.fn().mockResolvedValue(undefined) });

    const first = api.annotateRecord(record);
    await api.annotateRecord(record);
    expect(mock.annotateImage).toHaveBeenCalledTimes(1);

    release('/tmp/a.png');
    await first;
  });
});
