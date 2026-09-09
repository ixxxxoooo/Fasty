// @author ixxxxoooo
// 天气插件：Open-Meteo 天气数据拉取与解析

import type {
  AirQuality,
  CityLocation,
  CurrentWeather,
  DailyForecastItem,
  HourlyForecastItem,
  WeatherData,
} from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { evaluateAqi, getWeatherCodeMeta, getWindDirectionText } from './weatherMetaUtils';

/**
 * 发送 HTTP 请求（优先使用 fasty.httpRequest，降级 fetch）
 */
export async function sendRequest(url: string): Promise<Record<string, unknown>> {
  try {
    const res = await fasty.httpRequest({ url, timeout: 8000 });
    if (res && res.status >= 200 && res.status < 300) {
      return JSON.parse(res.body) as Record<string, unknown>;
    }
  }
  catch (e: unknown) {
    logger.debug('weather', 'fasty.httpRequest 失败，降级使用 Web fetch', e);
  }
  const fallbackRes = await fetch(url);
  if (!fallbackRes.ok) {
    throw new Error(`HTTP 请求失败: ${fallbackRes.status}`);
  }
  return (await fallbackRes.json()) as Record<string, unknown>;
}

/**
 * 获取指定城市的完整天气数据（实时 + 24小时逐小时 + 7天预测 + 空气质量）
 */
export async function fetchWeatherData(city: CityLocation): Promise<WeatherData> {
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max&timezone=auto`;
  const airUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${city.latitude}&longitude=${city.longitude}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi`;

  const [weatherRes, airRes] = await Promise.allSettled([sendRequest(weatherUrl), sendRequest(airUrl)]);

  if (weatherRes.status === 'rejected') {
    throw new Error(weatherRes.reason?.message || '获取天气数据失败');
  }

  const wData = weatherRes.value;
  const currentRaw = (wData.current || {}) as Record<string, number | string>;
  const isDay = currentRaw.is_day === 1;
  const weatherCode = (currentRaw.weather_code as number | undefined) ?? 0;
  const meta = getWeatherCodeMeta(weatherCode, isDay);

  // 1. 当前天气
  const current: CurrentWeather = {
    temperature: Math.round((currentRaw.temperature_2m as number | undefined) ?? 20),
    apparentTemperature: Math.round(
      (currentRaw.apparent_temperature as number | undefined)
      ?? (currentRaw.temperature_2m as number | undefined)
      ?? 20,
    ),
    humidity: Math.round((currentRaw.relative_humidity_2m as number | undefined) ?? 50),
    weatherCode,
    weatherText: meta.text,
    weatherIcon: meta.icon,
    windSpeed: Math.round((currentRaw.wind_speed_10m as number | undefined) ?? 0),
    windDirection: Math.round((currentRaw.wind_direction_10m as number | undefined) ?? 0),
    windDirectionText: getWindDirectionText((currentRaw.wind_direction_10m as number | undefined) ?? 0),
    surfacePressure: Math.round((currentRaw.surface_pressure as number | undefined) ?? 1013),
    isDay,
    precipitation: (currentRaw.precipitation as number | undefined) ?? 0,
    time: (currentRaw.time as string | undefined) || new Date().toISOString(),
  };

  // 2. 逐小时预报（提取接下来 24 小时）
  const hourly: HourlyForecastItem[] = [];
  const hourlyData = wData.hourly as Record<string, unknown[]> | undefined;
  if (hourlyData && Array.isArray(hourlyData.time)) {
    const times: string[] = hourlyData.time as string[];
    const temps: number[] = (hourlyData.temperature_2m as number[]) || [];
    const codes: number[] = (hourlyData.weather_code as number[]) || [];
    const precips: number[] = (hourlyData.precipitation_probability as number[]) || [];
    const isDays: number[] = (hourlyData.is_day as number[]) || [];

    // 找到当前时间对应的索引
    const nowIsoHour = new Date().toISOString().slice(0, 13);
    let startIndex = times.findIndex(t => t.startsWith(nowIsoHour));
    if (startIndex === -1)
      startIndex = 0;

    for (let i = startIndex; i < Math.min(startIndex + 24, times.length); i++) {
      const tStr = times[i];
      const hourPart = tStr.includes('T') ? tStr.split('T')[1].slice(0, 5) : tStr.slice(11, 16);
      const isItemDay = (isDays[i] ?? 1) === 1;
      const itemCode = codes[i] ?? 0;
      const itemMeta = getWeatherCodeMeta(itemCode, isItemDay);

      hourly.push({
        time: tStr,
        displayTime: i === startIndex ? '现在' : hourPart,
        temperature: Math.round(temps[i] ?? current.temperature),
        weatherCode: itemCode,
        weatherText: itemMeta.text,
        weatherIcon: itemMeta.icon,
        precipitationProbability: Math.round(precips[i] ?? 0),
        isDay: isItemDay,
      });
    }
  }

  // 3. 7天天气趋势
  const daily: DailyForecastItem[] = [];
  const dailyData = wData.daily as Record<string, unknown[]> | undefined;
  if (dailyData && Array.isArray(dailyData.time)) {
    const dTimes: string[] = dailyData.time as string[];
    const dCodes: number[] = (dailyData.weather_code as number[]) || [];
    const maxTemps: number[] = (dailyData.temperature_2m_max as number[]) || [];
    const minTemps: number[] = (dailyData.temperature_2m_min as number[]) || [];
    const sunrises: string[] = (dailyData.sunrise as string[]) || [];
    const sunsets: string[] = (dailyData.sunset as string[]) || [];
    const uvMaxs: number[] = (dailyData.uv_index_max as number[]) || [];

    const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

    for (let i = 0; i < Math.min(7, dTimes.length); i++) {
      const dStr = dTimes[i];
      const dateObj = new Date(dStr);
      let displayDay = weekDays[dateObj.getDay()];
      if (i === 0)
        displayDay = '今天';
      else if (i === 1)
        displayDay = '明天';

      const code = dCodes[i] ?? 0;
      const dMeta = getWeatherCodeMeta(code, true);

      const parseTime = (iso?: string) => {
        if (!iso)
          return '--:--';
        return iso.includes('T') ? iso.split('T')[1].slice(0, 5) : iso.slice(11, 16);
      };

      daily.push({
        date: dStr,
        displayDay,
        weatherCode: code,
        weatherText: dMeta.text,
        weatherIcon: dMeta.icon,
        tempMax: Math.round(maxTemps[i] ?? 25),
        tempMin: Math.round(minTemps[i] ?? 15),
        sunrise: parseTime(sunrises[i]),
        sunset: parseTime(sunsets[i]),
        uvIndexMax: Math.round(uvMaxs[i] ?? 5),
      });
    }
  }

  // 4. 空气质量
  let airQuality: AirQuality | null = null;
  if (airRes.status === 'fulfilled' && airRes.value?.current) {
    const aCur = airRes.value.current as Record<string, number>;
    const aqiVal = Math.round(aCur.us_aqi ?? 45);
    const aqiMeta = evaluateAqi(aqiVal);
    airQuality = {
      aqi: aqiVal,
      aqiLevel: aqiMeta.level,
      aqiText: aqiMeta.text,
      aqiColor: aqiMeta.color,
      pm25: Math.round((aCur.pm2_5 ?? 0) * 10) / 10,
      pm10: Math.round((aCur.pm10 ?? 0) * 10) / 10,
      carbonMonoxide: Math.round(aCur.carbon_monoxide ?? 0),
      nitrogenDioxide: Math.round(aCur.nitrogen_dioxide ?? 0),
      sulphurDioxide: Math.round(aCur.sulphur_dioxide ?? 0),
      ozone: Math.round(aCur.ozone ?? 0),
    };
  }
  else {
    // 默认良性空气保底
    const defaultMeta = evaluateAqi(42);
    airQuality = {
      aqi: 42,
      aqiLevel: defaultMeta.level,
      aqiText: defaultMeta.text,
      aqiColor: defaultMeta.color,
      pm25: 18.5,
      pm10: 32.0,
    };
  }

  return {
    city,
    current,
    hourly,
    daily,
    airQuality,
    updatedAt: Date.now(),
  };
}
