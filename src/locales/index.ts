// @author ixxxxoooo
/**
 * i18n configuration — vue-i18n setup
 * Default locale: en-US (English primary, switchable to Chinese)
 */
import { createI18n } from 'vue-i18n';
import enUS from './en-US';
import zhCN from './zh-CN';

export type LocaleKey = 'en-US' | 'zh-CN';

const i18n = createI18n({
  legacy: false,
  locale: 'en-US',
  fallbackLocale: 'en-US',
  messages: {
    'en-US': enUS,
    'zh-CN': zhCN,
  },
});

export default i18n;

/**
 * Switch the active locale at runtime
 * @param locale Target locale key
 */
export function setLocale(locale: LocaleKey) {
  i18n.global.locale.value = locale;
  document.documentElement.lang = locale;
}
