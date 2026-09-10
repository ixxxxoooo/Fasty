// @author ixxxxoooo
/**
 * i18n configuration — vue-i18n setup
 * Default locale: en-US (English primary, switchable to Chinese)
 */
import { createI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import enUS from './en-US';

export type LocaleKey = 'en-US' | 'zh-CN';

type MessageSchema<T extends object> = { [K in keyof T]: T[K] extends object ? MessageSchema<T[K]> : string };
const messages: MessageSchema<typeof enUS> = enUS;

const i18n = createI18n({
  legacy: false,
  locale: 'en-US',
  fallbackLocale: 'en-US',
  messages: {
    'en-US': messages,
    'zh-CN': messages,
  },
});

export default i18n;

/**
 * Switch the active locale at runtime
 * @param locale Target locale key
 */
let localeRequest = 0;
let chineseReady = false;
export async function setLocale(locale: LocaleKey): Promise<void> {
  const request = ++localeRequest;
  try {
    if (locale === 'zh-CN' && !chineseReady) {
      const { default: messages } = await import('./zh-CN');
      i18n.global.setLocaleMessage('zh-CN', messages);
      chineseReady = true;
    }
    if (request !== localeRequest)
      return;
    i18n.global.locale.value = locale;
    document.documentElement.lang = locale;
  }
  catch (error: unknown) {
    logger.error('i18n', '语言包加载失败', error);
  }
}
