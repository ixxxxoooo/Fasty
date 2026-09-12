import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
// OCR 文字识别插件组件测试
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import OcrPlugin from '../OcrPlugin.vue';

// Mock fasty-api
const mockRecognize = vi.fn().mockResolvedValue({
  text: '测试识别内容 Hello World',
  blocks: [
    { text: '测试识别内容', box: [10, 10, 100, 30] },
    { text: 'Hello World', box: [10, 40, 120, 60] },
  ],
});
const mockReadImage = vi.fn().mockResolvedValue('mock_base64_data');

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    ocr: {
      recognize: (...args: any[]) => mockRecognize(...args),
    },
    clipboard: {
      readImage: (...args: any[]) => mockReadImage(...args),
      write: vi.fn().mockResolvedValue(true),
    },
    showOpenDialog: vi.fn(),
    screenshot: {
      captureArea: vi.fn(),
    },
    image: {
      getDimensions: vi.fn().mockResolvedValue([100, 100]),
    },
    convertFileSrc: (path: string) => path,
    emitFastyEvent: vi.fn(),
  },
}));

vi.mock('@/composables/usePluginWindow', () => ({
  getCurrent: () => ({
    label: 'ocr',
    hide: vi.fn(),
    show: vi.fn(),
  }),
}));

let mockRouteQuery: Record<string, string> = {};

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mockRouteQuery }),
  useRouter: () => ({ push: vi.fn() }),
}));

describe('ocrPlugin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRouteQuery = {};
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('应正确渲染顶部操作栏与空状态提示', () => {
    const wrapper = mountWithI18n(OcrPlugin);

    expect(wrapper.find('.toolbar').exists()).toBe(true);
    const buttons = wrapper.findAll('.tool-btn');
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    expect(wrapper.find('.preview-empty').exists()).toBe(true);
  });

  it('当 matchType 为 img 且 sessionStorage 有图片缓存时应自动触发识别', async () => {
    mockRouteQuery = { matchType: 'img' };
    sessionStorage.setItem('fasty_pasted_image', 'data:image/png;base64,abc12345');

    mountWithI18n(OcrPlugin);
    await flushPromises();

    expect(mockRecognize).toHaveBeenCalled();
    expect(sessionStorage.getItem('fasty_pasted_image')).toBeNull();
  });

  it('点击粘贴识别按钮时应调用 clipboard.readImage 并识别', async () => {
    const wrapper = mountWithI18n(OcrPlugin);

    const pasteBtn = wrapper.findAll('.tool-btn')[1];
    await pasteBtn.trigger('click');
    await flushPromises();

    expect(mockReadImage).toHaveBeenCalled();
    expect(mockRecognize).toHaveBeenCalled();
  });
});
