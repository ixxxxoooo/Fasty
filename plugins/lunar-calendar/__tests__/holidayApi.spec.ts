// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';

const httpRequest = vi.hoisted(() => vi.fn());
vi.mock('@/services/fasty-api', () => ({ fasty: { httpRequest } }));

const { fetchHolidayYear, parseHolidayCn } = await import('../holidayApi');

const SAMPLE = JSON.stringify({
  year: 2027,
  days: [
    { name: '元旦', date: '2027-01-01', isOffDay: true },
    { name: '春节', date: '2027-02-06', isOffDay: false },
  ],
});

describe('holidayApi', () => {
  beforeEach(() => {
    httpRequest.mockReset();
    localStorage.clear();
  });

  it('parseHolidayCn 区分放假与调休', () => {
    const map = parseHolidayCn(JSON.parse(SAMPLE));
    expect(map['2027-01-01']).toMatchObject({ holiday: true, name: '元旦' });
    expect(map['2027-02-06']).toMatchObject({ holiday: false, name: '春节' });
  });

  it('首个镜像失败时使用下一个镜像，并写入缓存', async () => {
    httpRequest.mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce({ status: 200, body: SAMPLE });
    const map = await fetchHolidayYear(2027);
    expect(Object.keys(map)).toHaveLength(2);
    expect(httpRequest).toHaveBeenCalledTimes(2);
    httpRequest.mockClear();
    // 命中缓存，不再请求
    expect(Object.keys(await fetchHolidayYear(2027))).toHaveLength(2);
    expect(httpRequest).not.toHaveBeenCalled();
  });

  it('全部镜像失败时返回空对象（由内置数据兜底）', async () => {
    httpRequest.mockRejectedValue(new Error('net'));
    expect(await fetchHolidayYear(2031)).toEqual({});
  });

  it('年份数据尚未发布（404）时返回空对象', async () => {
    httpRequest.mockResolvedValueOnce({ status: 404, body: '' });
    expect(await fetchHolidayYear(2040)).toEqual({});
    expect(httpRequest).toHaveBeenCalledTimes(1);
  });
});
