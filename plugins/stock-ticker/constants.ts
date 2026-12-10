// @author ixxxxoooo
// 股票盯盘插件常量

/** A 股一个交易日的分时槽位数：9:30–11:30（121 点）+ 13:01–15:00（120 点）= 241 */
export const INTRADAY_SLOT_COUNT = 241;
/** 上午盘最后一个槽位（11:30） */
export const INTRADAY_MORNING_LAST_SLOT = 120;
/** 分时数据刷新最小间隔（毫秒），分时按分钟更新，无需随行情高频请求 */
export const INTRADAY_REFRESH_MS = 30_000;
/** 腾讯分时接口（主源），后接 `code=sh600519` */
export const TENCENT_MINUTE_URL = 'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=';
/** 新浪 1 分钟 K 线接口（备用源），参数 symbol / scale=1 / datalen */
export const SINA_MINUTE_URL
  = 'https://quotes.sina.cn/cn/api/jsonp_v2.php/var%20_x=/CN_MarketDataService.getKLineData?scale=1&ma=no&datalen=250&symbol=';

/** 腾讯批量行情接口（主源），后接 `sh600519,sz000858` */
export const TENCENT_QUOTE_URL = 'https://qt.gtimg.cn/q=';
/** 腾讯搜索接口（主源），后接关键字 */
export const TENCENT_SUGGEST_URL = 'https://smartbox.gtimg.cn/s3/?v=2&t=all&q=';
/** 新浪批量行情接口（备用源） */
export const SINA_QUOTE_URL = 'https://hq.sinajs.cn/list=';
/** 新浪搜索接口（备用源），type=11,12 为沪深 A/B 股 */
export const SINA_SUGGEST_URL = 'https://suggest3.sinajs.cn/suggest/type=11,12&key=';
/** 新浪接口要求的 Referer */
export const SINA_REFERER = 'https://finance.sina.com.cn';
/** 行情 / 搜索请求超时（毫秒） */
export const STOCK_REQUEST_TIMEOUT_MS = 8000;
/** 搜索建议最大条数 */
export const STOCK_SEARCH_MAX_RESULTS = 8;
