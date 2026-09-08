// @author ixxxxoooo
/**
 * 第三方在线书源配置定义
 * 不内置任何本地小说，全部来自用户导入或第三方书源检索
 */
import type { BookSource } from '../types';

/**
 * 预置第三方在线书源列表
 */
export const BUILTIN_SOURCES: BookSource[] = [
  {
    id: 'biquge',
    name: '笔趣阁源',
    baseUrl: 'https://www.xbiquge.la',
    enabled: true,
    search: async (keyword: string) => {
      const { searchOnlineBooks } = await import('./sourceManager');
      return searchOnlineBooks('biquge', keyword);
    },
    getToc: async (detailUrl: string) => {
      const { fetchOnlineToc } = await import('./sourceManager');
      return fetchOnlineToc('biquge', detailUrl);
    },
    getContent: async (chapterUrl: string) => {
      const { fetchOnlineChapter } = await import('./sourceManager');
      return fetchOnlineChapter('biquge', chapterUrl);
    },
  },
];
