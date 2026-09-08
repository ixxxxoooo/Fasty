// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CITY,
  evaluateAqi,
  getUvIndexMeta,
  getWeatherCodeMeta,
  getWindDirectionText,
  getWindLevelText,
  POPULAR_CITIES,
  toFahrenheit,
} from '../weatherApi';

describe('weatherApi 核心气象工具函数测试', () => {
  it('预设热门城市与默认保底城市应完整有效', () => {
    expect(POPULAR_CITIES.length).toBeGreaterThanOrEqual(8);
    expect(DEFAULT_CITY.name).toBe('北京');
    expect(DEFAULT_CITY.latitude).toBeGreaterThan(0);
    expect(DEFAULT_CITY.longitude).toBeGreaterThan(0);
  });

  it('wMO 天气现象码映射测试 (日间与夜间)', () => {
    // 0: 晴
    const sunnyDay = getWeatherCodeMeta(0, true);
    expect(sunnyDay.text).toBe('晴朗');
    expect(sunnyDay.icon).toBe('sun');
    expect(sunnyDay.theme).toBe('sunny');

    const sunnyNight = getWeatherCodeMeta(0, false);
    expect(sunnyNight.text).toBe('晴夜');
    expect(sunnyNight.icon).toBe('moon');

    // 2/3: 多云 / 阴
    expect(getWeatherCodeMeta(2).text).toBe('多云');
    expect(getWeatherCodeMeta(3).text).toBe('阴天');

    // 61/65: 雨
    expect(getWeatherCodeMeta(61).text).toBe('小雨');
    expect(getWeatherCodeMeta(65).theme).toBe('rain');

    // 71: 雪
    expect(getWeatherCodeMeta(71).theme).toBe('snow');

    // 95: 雷阵雨
    expect(getWeatherCodeMeta(95).theme).toBe('thunder');
  });

  it('风向与风力等级计算测试', () => {
    expect(getWindDirectionText(0)).toBe('北风');
    expect(getWindDirectionText(90)).toBe('东风');
    expect(getWindDirectionText(180)).toBe('南风');
    expect(getWindDirectionText(270)).toBe('西风');
    expect(getWindDirectionText(45)).toBe('东北风');

    expect(getWindLevelText(0)).toContain('0 级');
    expect(getWindLevelText(15)).toContain('3 级');
    expect(getWindLevelText(40)).toContain('6 级');
  });

  it('紫外线指数分析与建议测试', () => {
    const low = getUvIndexMeta(1);
    expect(low.label).toBe('最弱');
    expect(low.color).toBe('#10b981');

    const mid = getUvIndexMeta(4);
    expect(mid.label).toBe('中等');

    const danger = getUvIndexMeta(12);
    expect(danger.label).toBe('危险');
  });

  it('空气质量 AQI 评估测试', () => {
    const good = evaluateAqi(35);
    expect(good.level).toBe('good');
    expect(good.text).toBe('优');

    const moderate = evaluateAqi(75);
    expect(moderate.level).toBe('moderate');
    expect(moderate.text).toBe('良');

    const lightPollution = evaluateAqi(130);
    expect(lightPollution.level).toBe('unhealthySensitive');
    expect(lightPollution.text).toBe('轻度污染');

    const severe = evaluateAqi(350);
    expect(severe.level).toBe('hazardous');
  });

  it('摄氏度转华氏度测试', () => {
    expect(toFahrenheit(0)).toBe(32);
    expect(toFahrenheit(25)).toBe(77);
    expect(toFahrenheit(100)).toBe(212);
    expect(toFahrenheit(-10)).toBe(14);
  });
});
