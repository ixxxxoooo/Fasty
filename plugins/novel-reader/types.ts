// @author ixxxxoooo
/** 小说阅读插件核心数据模型 */

/** 单个章节结构 */
export interface Chapter {
  /** 章节序号（0-indexed） */
  id: number
  /** 章节标题 */
  title: string
  /** 章节正文字数（估算） */
  wordCount?: number
  /** 章节来源 URL（在线小说特有） */
  url?: string
  /** 是否已缓存正文 */
  cached?: boolean
  /** 章节正文（可选，内存暂存或渲染用） */
  content?: string
}

/** 书籍信息 */
export interface Book {
  /** 书籍唯一 ID（本地文件生成 UUID 或 hash，网络小说为 sourceId:bookId） */
  id: string
  /** 书名 */
  title: string
  /** 作者 */
  author: string
  /** 封面图 URL 或 Base64 或纯色/渐变封面代号 */
  cover?: string
  /** 简介摘要 */
  description?: string
  /** 书籍来源类型：local(本地导入) | online(在线书源) */
  sourceType: 'local' | 'online'
  /** 书源 ID（若是在线书籍） */
  sourceId?: string
  /** 在线书籍详情地址 */
  sourceUrl?: string
  /** 总章节数 */
  totalChapters: number
  /** 目录列表 */
  chapters: Chapter[]
  /** 当前阅读章节序号（0-indexed） */
  currentChapterIndex: number
  /** 当前阅读进度（章节内阅读百分比 0 ~ 100） */
  currentProgressPercent: number
  /** 整体阅读进度（0 ~ 100） */
  scrollProgress?: number
  /** 当前章节阅读滚动位置（滚动模式使用） */
  scrollOffset?: number
  /** 上次阅读时间戳（毫秒） */
  lastReadTime: number
  /** 加入书架时间戳（毫秒） */
  addedTime?: number
  /** 创建时间戳（毫秒） */
  createTime?: number
  /** 是否置顶 */
  isPinned?: boolean
}

/** 阅读器视觉主题配置 */
export type ReaderTheme = 'white' | 'parchment' | 'green' | 'night' | 'dark';

/** 字体族配置 */
export type ReaderFontFamily = 'sans' | 'serif' | 'kaiti';

/** 翻页模式 */
export type ReaderPageMode = 'scroll' | 'page';

/** 阅读器排版偏好设置 */
export interface ReaderSettings {
  /** 视觉色彩主题 */
  theme: ReaderTheme
  /** 字体族 */
  fontFamily: ReaderFontFamily
  /** 字号（px），默认 18，范围 14 ~ 32 */
  fontSize: number
  /** 行高倍数，默认 1.8，范围 1.4 ~ 2.4 */
  lineHeight: number
  /** 页面左右内边距（px），默认 40 */
  paddingX: number
  /** 翻页阅读模式：scroll 垂直滚动 | page 左右平滑分页 */
  pageMode: ReaderPageMode
  /** 段落首行缩进（字数，一般为 2） */
  indent: boolean
  /** 标题栏是否自动隐藏（沉浸式无遮挡） */
  autoHideHeader: boolean
}

/** 默认阅读设置 */
export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'parchment',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.8,
  paddingX: 40,
  pageMode: 'scroll',
  indent: true,
  autoHideHeader: true,
};

/** 搜索匹配到的网络书籍条目 */
export interface SearchBookResult {
  /** 书籍标题 */
  title: string
  /** 作者 */
  author: string
  /** 封面 URL */
  cover?: string
  /** 简介 */
  description?: string
  /** 分类标签 */
  category?: string
  /** 最新章节标题 */
  latestChapter?: string
  /** 详情链接 URL */
  detailUrl: string
  /** 来源书源 ID */
  sourceId: string
  /** 来源书源名称 */
  sourceName: string
}

/** 书源模板类型：legacy(经典表格+waps.php) | modern(/info/详情+/search.html POST+base64 混淆正文) */
export type BookSourceKind = 'legacy' | 'modern';

/** 书源搜索接口配置 */
export interface BookSourceSearchConfig {
  /** 搜索请求地址（不含查询串，keyword 通过 param 字段提交） */
  url: string
  /** 请求方法：GET / POST，默认 GET */
  method?: 'GET' | 'POST'
  /** 关键词字段名：GET 拼为 query，POST 拼为 urlencoded body，默认 searchkey */
  param?: string
}

/** 声明式书源配置（快速新增 / 切换笔趣阁镜像，避免重复实现解析器） */
export interface BookSourceConfig {
  /** 书源唯一 ID（落库书籍 sourceId 关联用，变更即失效） */
  id: string
  /** 书源展示名称 */
  name: string
  /** 站点根地址（https://host） */
  baseUrl: string
  /** 是否启用 */
  enabled: boolean
  /** 站点页面模板类型，决定搜索 / 目录 / 正文解析器 */
  kind: BookSourceKind
  /** 搜索接口定义 */
  search: BookSourceSearchConfig
}

/** 书源规范定义 */
export interface BookSource {
  id: string
  name: string
  baseUrl: string
  enabled: boolean
  search: (keyword: string) => Promise<SearchBookResult[]>
  getToc: (detailUrl: string) => Promise<{ chapters: Chapter[], description?: string, cover?: string }>
  getContent: (chapterUrl: string) => Promise<string>
}
