// @author ixxxxoooo
/**
 * 天气数据服务 — 接入 Open-Meteo 高性能免费开放气象接口与高精度本地 IP 定位
 * 无需 API Key，覆盖国内所有城市与全球坐标，毫秒级响应
 * （barrel re-export）
 */

export { DEFAULT_CITY, POPULAR_CITIES } from './weatherConstants';

export { fetchWeatherData } from './weatherFetchApi';
export { detectLocationByIp, searchCities } from './weatherGeoApi';

export type { WeatherCodeMeta } from './weatherMetaUtils';

export {
  evaluateAqi,
  getUvIndexMeta,
  getWeatherCodeMeta,
  getWindDirectionText,
  getWindLevelText,
  toFahrenheit,
} from './weatherMetaUtils';
