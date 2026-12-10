// @author ixxxxoooo
// 股票盯盘插件常量

/** 迷你走势线保留的价格点数量 */
export const HISTORY_MAX_POINTS = 30;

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
