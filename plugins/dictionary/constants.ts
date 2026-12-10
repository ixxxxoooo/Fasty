// @author ixxxxoooo
// 简明英汉词典 — 常量配置

/** 搜索历史最大保留数量 */
export const MAX_HISTORY = 30;

/** 搜索历史 localStorage 键名 */
export const HISTORY_STORAGE_KEY = 'fasty_dictionary_history';

/** 输入防抖延迟（毫秒） */
export const SEARCH_DEBOUNCE_MS = 30;

/** 复制反馈持续时间（毫秒） */
export const COPY_FEEDBACK_DURATION_MS = 1500;

/** 有道词典详情接口（非官方公开接口，字段稳定多年） */
export const YOUDAO_DETAIL_URL = 'https://dict.youdao.com/jsonapi_s?doctype=json&jsonversion=4&le=eng&q=';

/** 有道联想接口 */
export const YOUDAO_SUGGEST_URL = 'https://dict.youdao.com/suggest?ver=3.0&doctype=json&cache=false&le=en&num=';

/** 有道真人发音接口：type=1 英音，type=2 美音 */
export const YOUDAO_AUDIO_URL = 'https://dict.youdao.com/dictvoice?audio=';

/** 在线请求超时（毫秒） */
export const ONLINE_TIMEOUT_MS = 8000;

/** 联想候选最大条数 */
export const SUGGEST_MAX_COUNT = 10;

/** 在线增强开关 localStorage 键名 */
export const ONLINE_ENABLED_KEY = 'fasty_dictionary_online';

/** 在线详情内存缓存上限（词条数） */
export const ONLINE_CACHE_LIMIT = 100;

/** 各类在线内容的展示上限 */
export const ONLINE_LIMITS = {
  sentences: 6,
  phrases: 12,
  collins: 8,
  english: 8,
  related: 10,
} as const;
