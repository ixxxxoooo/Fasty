// @author ixxxxoooo
/**
 * 内置第三方在线书源配置
 * 不内置任何本地小说，全部来自用户导入或第三方书源检索。
 *
 * 笔趣阁镜像站点域名更换频繁且大量无法稳定访问，因此：
 * 1. 通过声明式 BookSourceConfig 快速启用/停用镜像，无需重复实现解析器；
 * 2. modern 模板（div.item 搜索 + /book/{id}/mulu_{n}.html 目录 + base64 正文）
 *    与 legacy 模板（表格搜索 + waps.php）均已由 sourceManager 支持；
 * 3. 新增镜像：复制下方配置并修改 id/baseUrl 即可；同模板换域名无需改代码。
 */
import type { BookSource, BookSourceConfig } from '../types';
import { createSource } from './sourceManager';

/**
 * 内置书源配置列表（按此表顺序依次搜索）
 * 现默认启用经实测可用的 biqug.com（2026-09 验证可搜索/抓目录/读正文）。
 * legacy 镜像多已下线，保留配置示例供站点恢复或新增镜像时快速启用。
 */
export const BUILTIN_SOURCE_CONFIGS: BookSourceConfig[] = [
  {
    id: 'biqug',
    name: '笔趣阁新源',
    baseUrl: 'https://www.biqug.com',
    kind: 'modern',
    enabled: true,
    search: {
      url: 'https://www.biqug.com/search.html',
      method: 'POST',
      param: 's',
    },
  },
  // 示例：同模板的备用镜像（启用前请确认站点可达且为 modern 结构）
  // {
  //   id: 'biqug2',
  //   name: '笔趣阁镜像二',
  //   baseUrl: 'https://example.com',
  //   kind: 'modern',
  //   enabled: false,
  //   search: {
  //     url: 'https://example.com/search.html',
  //     method: 'POST',
  //     param: 's',
  //   },
  // },
  // 示例：经典表格模板（legacy），站点恢复后可启用
  // {
  //   id: 'biquge',
  //   name: '笔趣阁源',
  //   baseUrl: 'https://www.xbiquge.la',
  //   kind: 'legacy',
  //   enabled: false,
  //   search: {
  //     url: 'https://www.xbiquge.la/modules/article/waps.php',
  //     method: 'GET',
  //     param: 'searchkey',
  //   },
  // },
];

/**
 * 预置第三方在线书源实例列表
 */
export const BUILTIN_SOURCES: BookSource[] = BUILTIN_SOURCE_CONFIGS.map(createSource);
