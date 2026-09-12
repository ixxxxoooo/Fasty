import type { FileResult, SearchItem } from '@/types';
// @author ixxxxoooo
// 搜索结果组件测试
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FileIcon from '@/components/common/FileIcon.vue';
import { mountWithI18n } from '@/utils/testUtils';
import SearchResults from '../SearchResults.vue';

/** Mock Tauri 接口 */
vi.mock('@/services/tauri', () => ({
  getAppIcon: vi.fn().mockResolvedValue(null),
}));

/** 测试用搜索数据 */
const mockResults: SearchItem[] = [
  {
    id: 'json-formatter',
    title: 'JSON Formatter',
    subtitle: 'JSON 格式化',
    icon: 'braces',
    item_type: 'plugin',
    keywords: ['json'],
    score: 100,
    plugin_id: 'json-formatter',
  },
  {
    id: 'calc-pad',
    title: '计算稿纸',
    subtitle: '多行计算',
    icon: 'calculator',
    item_type: 'plugin',
    keywords: ['calc'],
    score: 80,
    plugin_id: 'calc-pad',
  },
];

/** 测试用应用数据 */
const mockAppResult: SearchItem = {
  id: 'app:/Applications/Safari.app',
  title: 'Safari',
  subtitle: '/Applications/Safari.app',
  icon: 'app',
  item_type: 'app',
  keywords: ['safari'],
  score: 90,
  plugin_id: null,
};

/** 测试用文件数据 */
const mockFileResults: FileResult[] = [
  {
    name: 'README.md',
    path: '/Users/test/README.md',
    file_type: 'file',
    size: 1024,
  },
  {
    name: 'Documents',
    path: '/Users/test/Documents',
    file_type: 'folder',
    size: null,
  },
];

describe('searchResults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** 测试渲染结果列表 */
  it('应正确渲染搜索结果列表', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    const items = wrapper.findAll('.result-item');
    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain('JSON Formatter');
    expect(items[1].text()).toContain('计算稿纸');
  });

  /** 测试选中高亮 */
  it('选中项应有高亮样式', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 1,
      },
    });

    const items = wrapper.findAll('.result-item');
    expect(items[0].classes()).not.toContain('selected');
    expect(items[1].classes()).toContain('selected');
  });

  /** 测试空状态 */
  it('无结果时应显示空状态提示', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [],
        selectedIndex: 0,
        emptyText: '未找到匹配项',
      },
    });

    expect(wrapper.find('.empty-state').exists()).toBe(true);
    expect(wrapper.text()).toContain('未找到匹配项');
  });

  /** 测试点击激活事件 — 同时触发 select 和 activate */
  it('点击条目应触发 select 和 activate 事件', async () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    await wrapper.findAll('.result-item')[0].trigger('click');
    expect(wrapper.emitted('activate')).toBeTruthy();
    expect(wrapper.emitted('activate')![0]).toEqual([mockResults[0]]);
    expect(wrapper.emitted('select')).toBeTruthy();
    expect(wrapper.emitted('select')![0]).toEqual([0]);
  });

  /** 测试鼠标悬停不改变选中状态 */
  it('鼠标悬停不应触发 select 事件', async () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    await wrapper.findAll('.result-item')[1].trigger('mouseenter');
    expect(wrapper.emitted('select')).toBeFalsy();
  });

  /** 测试加载状态 — 无旧结果时显示空状态，有旧结果时保留旧结果（不闪烁） */
  it('加载中但无结果时不应显示空状态（避免闪烁）', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [],
        selectedIndex: 0,
        isLoading: true,
      },
    });

    // loading 期间也不显示空状态（避免闪→结果→闪的循环）
    expect(wrapper.find('.empty-state').exists()).toBe(false);
  });

  /** 测试类型标签显示 */
  it('各结果项应显示类型标签', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    const types = wrapper.findAll('.result-type');
    expect(types).toHaveLength(2);
    expect(types[0].text()).toBe('插件');
    expect(types[1].text()).toBe('插件');
  });

  /** 测试右侧标签显示命令来源插件名称 */
  it('传入 pluginNames 时右侧应显示来源插件名称', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
        pluginNames: {
          'json-formatter': 'JSON 格式化器',
          'calc-pad': '计算稿纸',
        },
      },
    });

    const types = wrapper.findAll('.result-type');
    expect(types[0].text()).toBe('JSON 格式化器');
    expect(types[1].text()).toBe('计算稿纸');
  });

  /** 测试应用类型结果渲染 — 和插件保持同样格式 */
  it('应用类型应显示应用名称和路径（副标题）', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [mockAppResult],
        selectedIndex: 0,
      },
    });

    expect(wrapper.text()).toContain('Safari');
    expect(wrapper.text()).toContain('/Applications/Safari.app');
    // 应用路径作为副标题展示，不再有独立的 result-path
    expect(wrapper.find('.result-subtitle').exists()).toBe(true);
  });

  /** 测试文件分组独立展示 */
  it('文件结果应在独立分组中展示', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [],
        fileResults: mockFileResults,
        selectedIndex: 0,
      },
    });

    expect(wrapper.find('.file-section').exists()).toBe(true);
    expect(wrapper.text()).toContain('文件');
    expect(wrapper.text()).toContain('README.md');
    expect(wrapper.text()).toContain('Documents');
    expect(wrapper.find('.empty-state').exists()).toBe(false);
  });

  /** 测试有文件结果时不显示空状态 */
  it('仅有文件结果时不应显示空状态', () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [],
        fileResults: mockFileResults,
        selectedIndex: 0,
        emptyText: '未找到匹配项',
      },
    });

    expect(wrapper.find('.empty-state').exists()).toBe(false);
    expect(wrapper.find('.file-section').exists()).toBe(true);
  });

  /** 测试根据文件后缀渲染对应图标和分类样式 */
  it('应根据文件类型后缀渲染对应的文件图标', () => {
    const testFiles: FileResult[] = [
      { name: 'main.ts', path: '/test/main.ts', file_type: 'file', size: 100 },
      { name: 'test.php', path: '/test/test.php', file_type: 'file', size: 150 },
      { name: 'photo.png', path: '/test/photo.png', file_type: 'file', size: 200 },
      { name: 'docs', path: '/test/docs', file_type: 'folder', size: null },
    ];
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [],
        fileResults: testFiles,
        selectedIndex: 0,
      },
    });

    const fileItems = wrapper.findAll('.file-item');
    expect(fileItems).toHaveLength(4);

    const fileIcons = wrapper.findAllComponents(FileIcon);
    expect(fileIcons).toHaveLength(4);
    expect(fileIcons[0].props('name')).toBe('main.ts');
    expect(fileIcons[0].props('fileType')).toBe('file');
    expect(fileIcons[1].props('name')).toBe('test.php');
    expect(fileIcons[2].props('name')).toBe('photo.png');
    expect(fileIcons[3].props('name')).toBe('docs');
    expect(fileIcons[3].props('fileType')).toBe('folder');

    // 图标 SVG 正常渲染
    const svgs = wrapper.findAll('.file-icon-svg');
    expect(svgs).toHaveLength(4);
  });

  /** 测试主结果列表中的文件项渲染文件图标 */
  it('主结果列表中的文件项应渲染 FileIcon', () => {
    const fileItem: SearchItem = {
      id: 'file:index.php',
      title: 'index.php',
      subtitle: '/projects/index.php',
      icon: 'file',
      item_type: 'file',
      keywords: ['php'],
      score: 95,
      plugin_id: null,
    };
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [fileItem],
        selectedIndex: 0,
      },
    });

    const fileIcon = wrapper.findComponent(FileIcon);
    expect(fileIcon.exists()).toBe(true);
    expect(fileIcon.props('name')).toBe('index.php');
  });

  /** 测试点击文件项触发 activateFile 事件 */
  it('点击文件项应触发 activateFile 事件', async () => {
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: [],
        fileResults: mockFileResults,
        selectedIndex: 0,
      },
    });

    await wrapper.findAll('.file-item')[0].trigger('click');
    expect(wrapper.emitted('activateFile')).toBeTruthy();
    expect(wrapper.emitted('activateFile')![0]).toEqual([mockFileResults[0]]);
  });

  /** 测试滚动条在滚动时显示并在停止后隐藏 */
  it('滚动时应添加 is-scrolling class 并在停止后自动隐藏', async () => {
    vi.useFakeTimers();
    const wrapper = mountWithI18n(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    const container = wrapper.find('.search-results');
    expect(container.classes()).not.toContain('is-scrolling');

    // 触发滚动事件
    await container.trigger('scroll');
    expect(container.classes()).toContain('is-scrolling');

    // 快进 1000ms 停止滚动
    vi.advanceTimersByTime(1000);
    await wrapper.vm.$nextTick();
    expect(container.classes()).not.toContain('is-scrolling');

    vi.useRealTimers();
  });
});
