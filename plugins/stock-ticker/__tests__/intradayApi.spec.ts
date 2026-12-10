// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';

const httpRequest = vi.hoisted(() => vi.fn());
vi.mock('@/services/fasty-api', () => ({ fasty: { httpRequest } }));

const { fetchIntraday, minuteToSlot, parseSinaMinute, parseTencentMinute } = await import('../intradayApi');

/** 腾讯分时响应样例（含午休跨越与重复的 1130 / 1300） */
const TENCENT_BODY = JSON.stringify({
  code: 0,
  data: {
    sh600519: {
      data: {
        date: '20261210',
        data: [
          '0930 1520.00 437 66424000.00',
          '0931 1515.00 1106 167682621.00',
          '1130 1528.00 20000 3000000000.00',
          '1300 1527.00 20100 3010000000.00',
          '1301 1526.50 20200 3020000000.00',
          '1500 1525.52 28986 4426462893.56',
          '1510 1525.52 28986 4426462893.56',
        ],
      },
    },
  },
});

const SINA_BODY
  = '/*<script>location.href=\'//sina.com\';</script>*/\nvar _x=([{"day":"2026-12-09 15:00:00","close":"1500.000"},{"day":"2026-12-10 09:31:00","close":"1518.000"},{"day":"2026-12-10 13:01:00","close":"1522.500"},{"day":"2026-12-10 15:00:00","close":"1525.520"}]);';

describe('minuteToSlot', () => {
  it('上午盘 9:30 → 0，11:30 → 120', () => {
    expect(minuteToSlot(9, 30)).toBe(0);
    expect(minuteToSlot(11, 30)).toBe(120);
  });
  it('下午盘 13:00 与 11:30 同槽（午休不占横轴），15:00 → 240', () => {
    expect(minuteToSlot(13, 0)).toBe(120);
    expect(minuteToSlot(13, 1)).toBe(121);
    expect(minuteToSlot(15, 0)).toBe(240);
  });
  it('盘前 / 午休 / 盘后返回 null', () => {
    expect(minuteToSlot(9, 15)).toBeNull();
    expect(minuteToSlot(12, 0)).toBeNull();
    expect(minuteToSlot(15, 10)).toBeNull();
  });
});

describe('parseTencentMinute', () => {
  it('解析分时点、去重同槽位并丢弃盘后数据', () => {
    const series = parseTencentMinute(TENCENT_BODY, 'sh600519');
    expect(series?.date).toBe('20261210');
    const slots = series?.points.map(p => p.slot);
    expect(slots).toEqual([0, 1, 120, 121, 240]);
    // 1130 与 1300 同槽，保留后者
    expect(series?.points.find(p => p.slot === 120)?.price).toBe(1527);
  });
  it('非法 JSON / 无数据返回 null', () => {
    expect(parseTencentMinute('oops', 'sh600519')).toBeNull();
    expect(parseTencentMinute('{"data":{}}', 'sh600519')).toBeNull();
  });
});

describe('parseSinaMinute', () => {
  it('只取最新交易日并映射槽位', () => {
    const series = parseSinaMinute(SINA_BODY);
    expect(series?.date).toBe('20261210');
    expect(series?.points).toEqual([
      { slot: 1, price: 1518 },
      { slot: 121, price: 1522.5 },
      { slot: 240, price: 1525.52 },
    ]);
  });
  it('无法识别时返回 null', () => {
    expect(parseSinaMinute('nothing')).toBeNull();
  });
});

describe('fetchIntraday 回退', () => {
  beforeEach(() => {
    httpRequest.mockReset();
  });

  it('腾讯成功时不请求新浪', async () => {
    httpRequest.mockResolvedValueOnce({ status: 200, body: TENCENT_BODY });
    const series = await fetchIntraday({ code: '600519', market: 1 });
    expect(series?.points.length).toBe(5);
    expect(httpRequest).toHaveBeenCalledTimes(1);
    expect(httpRequest.mock.calls[0][0].url).toContain('code=sh600519');
  });

  it('腾讯失败时回退新浪（带 Referer）', async () => {
    httpRequest.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ status: 200, body: SINA_BODY });
    const series = await fetchIntraday({ code: '600519', market: 1 });
    expect(series?.points.length).toBe(3);
    expect(httpRequest.mock.calls[1][0].url).toContain('symbol=sh600519');
    expect(httpRequest.mock.calls[1][0].headers.Referer).toBeTruthy();
  });

  it('两个源都失败返回 null', async () => {
    httpRequest.mockImplementation(async () => {
      throw new Error('down');
    });
    expect(await fetchIntraday({ code: '600519', market: 1 })).toBeNull();
  });
});
