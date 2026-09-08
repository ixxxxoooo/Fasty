// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import Weather from '../Weather.vue';

const { mockWeatherData } = vi.hoisted(() => {
  return {
    mockWeatherData: {
      city: {
        id: 'wuhan',
        name: '武汉',
        admin1: '湖北',
        country: '中国',
        latitude: 30.5851,
        longitude: 114.2662,
        isCurrent: true,
      },
      current: {
        temperature: 24,
        apparentTemperature: 25,
        humidity: 65,
        weatherCode: 1,
        weatherText: '多云',
        weatherIcon: 'cloud-sun',
        windSpeed: 14,
        windDirection: 90,
        windDirectionText: '东风',
        surfacePressure: 1016,
        isDay: true,
        precipitation: 0,
        time: '2026-09-08T14:00',
      },
      hourly: [
        {
          time: '2026-09-08T14:00',
          displayTime: '现在',
          temperature: 24,
          weatherCode: 1,
          weatherText: '多云',
          weatherIcon: 'cloud-sun',
          precipitationProbability: 10,
          isDay: true,
        },
        {
          time: '2026-09-08T15:00',
          displayTime: '15:00',
          temperature: 25,
          weatherCode: 2,
          weatherText: '多云',
          weatherIcon: 'cloud',
          precipitationProbability: 0,
          isDay: true,
        },
      ],
      daily: [
        {
          date: '2026-09-08',
          displayDay: '今天',
          weatherCode: 1,
          weatherText: '多云',
          weatherIcon: 'cloud-sun',
          tempMax: 28,
          tempMin: 19,
          sunrise: '06:05',
          sunset: '18:38',
          uvIndexMax: 6,
        },
        {
          date: '2026-09-09',
          displayDay: '明天',
          weatherCode: 61,
          weatherText: '小雨',
          weatherIcon: 'cloud-rain',
          tempMax: 26,
          tempMin: 18,
          sunrise: '06:06',
          sunset: '18:37',
          uvIndexMax: 3,
        },
      ],
      airQuality: {
        aqi: 38,
        aqiLevel: 'good',
        aqiText: '优',
        aqiColor: '#10b981',
        pm25: 14.2,
        pm10: 28.0,
      },
      updatedAt: Date.now(),
    },
  };
});

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    httpRequest: vi.fn().mockResolvedValue({ status: 200, body: '{}' }),
    db: {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(true),
    },
  },
}));

vi.mock('../weatherApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../weatherApi')>();
  return {
    ...actual,
    detectLocationByIp: vi.fn().mockResolvedValue(mockWeatherData.city),
    fetchWeatherData: vi.fn().mockResolvedValue(mockWeatherData),
    searchCities: vi
      .fn()
      .mockResolvedValue([
        { id: 'shanghai', name: '上海', admin1: '上海', country: '中国', latitude: 31.23, longitude: 121.47 },
      ]),
  };
});

describe('weather.vue 天气主组件测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('天气组件正常挂载并渲染主视觉天气、预报与指标卡片', async () => {
    const wrapper = mountWithI18n(Weather);
    await flushPromises();

    expect(wrapper.exists()).toBe(true);

    // 顶部操作栏验证
    expect(wrapper.find('.weather-topbar').exists()).toBe(true);
    expect(wrapper.find('.city-name').text()).toBe('武汉');
    expect(wrapper.find('.admin-name').text()).toBe('湖北');
    expect(wrapper.find('.current-badge').exists()).toBe(true);

    // 验证主视觉 Hero Card
    expect(wrapper.find('.hero-card').exists()).toBe(true);
    expect(wrapper.find('.hero-temp-val').text()).toBe('24');
    expect(wrapper.find('.hero-desc').text()).toBe('多云');
    expect(wrapper.find('.aqi-pill').text()).toContain('AQI 38 · 优');

    // 验证 24 小时逐小时卡片区
    expect(wrapper.find('.hourly-section').exists()).toBe(true);
    const hourlyItems = wrapper.findAll('.hourly-item');
    expect(hourlyItems.length).toBe(2);
    expect(hourlyItems[0].text()).toContain('现在');
    expect(hourlyItems[0].text()).toContain('24°');

    // 验证 7 天天气趋势区
    expect(wrapper.find('.daily-section').exists()).toBe(true);
    const dailyRows = wrapper.findAll('.daily-row');
    expect(dailyRows.length).toBe(2);
    expect(dailyRows[0].text()).toContain('今天');
    expect(dailyRows[0].text()).toContain('28°');

    // 验证生活指标网格卡片 (AQI / UV / 风力 / 湿度 / 日出日落 / 气压)
    const metricCards = wrapper.findAll('.metric-card');
    expect(metricCards.length).toBe(6);
    expect(wrapper.text()).toContain('空气质量');
    expect(wrapper.text()).toContain('紫外线指数');
    expect(wrapper.text()).toContain('风向风力');
    expect(wrapper.text()).toContain('相对湿度');
    expect(wrapper.text()).toContain('日出日落');
    expect(wrapper.text()).toContain('气压');

    wrapper.unmount();
  });

  it('支持切换温度单位 (°C ↔ °F)', async () => {
    const wrapper = mountWithI18n(Weather);
    await flushPromises();

    // 初始应为摄氏度 24°
    expect(wrapper.find('.hero-temp-val').text()).toBe('24');

    // 点击切换单位胶囊按钮
    const unitBtn = wrapper.find('.action-capsule-btn');
    expect(unitBtn.exists()).toBe(true);
    await unitBtn.trigger('click');
    await flushPromises();

    // 24°C 转华氏度为 75°F
    expect(wrapper.find('.hero-temp-val').text()).toBe('75');

    // 再次点击切回摄氏度
    await unitBtn.trigger('click');
    await flushPromises();
    expect(wrapper.find('.hero-temp-val').text()).toBe('24');

    wrapper.unmount();
  });

  it('点击城市名称展开常用城市管理抽屉', async () => {
    const wrapper = mountWithI18n(Weather);
    await flushPromises();

    expect(wrapper.find('.city-drawer').exists()).toBe(false);

    // 点击左上角城市按钮
    await wrapper.find('.city-selector-btn').trigger('click');
    await flushPromises();

    // 抽屉展开
    expect(wrapper.find('.city-drawer').exists()).toBe(true);
    expect(wrapper.find('.drawer-title').exists()).toBe(true);
    expect(wrapper.findAll('.city-row').length).toBeGreaterThanOrEqual(1);

    // 关闭抽屉
    await wrapper.find('.close-drawer-btn').trigger('click');
    await flushPromises();
    expect(wrapper.find('.city-drawer').exists()).toBe(false);

    wrapper.unmount();
  });
});
