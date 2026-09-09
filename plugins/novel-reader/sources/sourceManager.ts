// @author ixxxxoooo
/**
 * 书源网络请求调度器、内容解析与批量离线下载引擎
 * 支持第三方公共书源实时检索、目录抓取、正文广告清洗与本地 IndexedDB 离线缓存
 *
 * 解析器按站点模板类型（BookSourceKind）分派，同时兼容两代笔趣阁模板：
 * - legacy：经典表格结果 + waps.php 搜索 + 明文字符正文（旧镜像）
 * - modern：div.item 结果卡 + /search.html POST + /book/{id}/mulu_{n}.html 分页目录
 *           + 正文经 `xxx.gwe('base64')` 混淆后由 document.writeln 输出（新镜像）
 *
 * 新增 / 切换镜像书源：在 builtinSources.ts 声明一条 BookSourceConfig 即可，
 * 无需重复实现解析器；同模板更换域名只需改 baseUrl。
 * （barrel re-export）
 */

export {
  cleanNovelContent,
  decodeBase64Utf8,
  decodeObfuscatedContent,
  extractContentInner,
  normalizeUrl,
} from './sourceContentUtils';

export {
  batchDownloadBook,
  createSource,
  fetchBookDetail,
  fetchOnlineChapter,
  fetchOnlineToc,
  searchBooksAcrossSources,
  searchOnlineBooks,
} from './sourceFetch';

export { getSourceConfig, registerSourceConfig } from './sourceRegistry';

export {
  detectCatalogDir,
  parseBookIntroAndCover,
  parseLegacySearchHtml,
  parseModernSearchHtml,
  parseTocRows,
} from './sourceSearchParsers';
