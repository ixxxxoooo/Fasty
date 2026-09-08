// @author ixxxxoooo
/** 天气插件数据类型定义 */

export interface CityLocation {
  id: string | number
  name: string
  admin1?: string
  country?: string
  latitude: number
  longitude: number
  isCurrent?: boolean
}

export interface CurrentWeather {
  temperature: number
  apparentTemperature: number
  humidity: number
  weatherCode: number
  weatherText: string
  weatherIcon: string
  windSpeed: number
  windDirection: number
  windDirectionText: string
  surfacePressure: number
  isDay: boolean
  precipitation: number
  time: string
}

export interface HourlyForecastItem {
  time: string
  displayTime: string
  temperature: number
  weatherCode: number
  weatherText: string
  weatherIcon: string
  precipitationProbability: number
  isDay: boolean
}

export interface DailyForecastItem {
  date: string
  displayDay: string
  weatherCode: number
  weatherText: string
  weatherIcon: string
  tempMax: number
  tempMin: number
  sunrise: string
  sunset: string
  uvIndexMax: number
}

export type AqiLevelKey = 'good' | 'moderate' | 'unhealthySensitive' | 'unhealthy' | 'veryUnhealthy' | 'hazardous';

export interface AirQuality {
  aqi: number
  aqiLevel: AqiLevelKey
  aqiText: string
  aqiColor: string
  pm25: number
  pm10: number
  carbonMonoxide?: number
  nitrogenDioxide?: number
  sulphurDioxide?: number
  ozone?: number
}

export interface WeatherData {
  city: CityLocation
  current: CurrentWeather
  hourly: HourlyForecastItem[]
  daily: DailyForecastItem[]
  airQuality: AirQuality | null
  updatedAt: number
}

export interface WeatherSettings {
  unit: 'c' | 'f'
  savedCities: CityLocation[]
  currentCityId: string | number
  autoRefreshInterval: number // 分钟
}
