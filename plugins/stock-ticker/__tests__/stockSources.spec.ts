// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';

const httpRequest = vi.hoisted(() => vi.fn());
vi.mock('@/services/fasty-api', () => ({ fasty: { httpRequest } }));

const {
  fetchQuotesWithFallback,
  parseSinaQuotes,
  parseSinaSuggest,
  parseTencentQuotes,
  parseTencentSuggest,
  searchStocks,
  toSymbol,
} = await import('../stockSources');

/** 构造腾讯行情行：第 31/32/33/34 位为涨跌额/涨跌幅/最高/最低 */
function tencentLine(code: string, name: string, price: string, preClose: string): string {
  const f = Array.from({ length: 40 }).fill('0');
  f[0] = '1';
  f[1] = name;
  f[2] = code;
  f[3] = price;
  f[4] = preClose;
  f[5] = '1500';
  f[6] = '28976';
  f[31] = '2.52';
  f[32] = '0.17';
  f[33] = '1533.00';
  f[34] = '1510.80';
  return `v_sh${code}="${f.join('~')}";`;
}

const SINA_LINE
  = 'var hq_str_sh600519="贵州茅台,1520.000,1523.000,1525.520,1533.000,1510.800,1525.520,1525.600,2897585,4424914467.000,279";';

describe('stockSources 解析', () => {
  it('toSymbol 按市场加前缀', () => {
    expect(toSymbol({ code: '600519', market: 1 })).toBe('sh600519');
    expect(toSymbol({ code: '399006', market: 0 })).toBe('sz399006');
  });

  it('解析腾讯行情', () => {
    const [q] = parseTencentQuotes(tencentLine('600519', '贵州茅台', '1525.52', '1523.00'));
    expect(q).toMatchObject({
      code: '600519',
      name: '贵州茅台',
      price: 1525.52,
      preClose: 1523,
      change: 2.52,
      changePercent: 0.17,
      high: 1533,
      low: 1510.8,
      volumeLots: 28976,
    });
  });

  it('腾讯无匹配标的（v_pv_none_match）被忽略', () => {
    expect(parseTencentQuotes('v_pv_none_match="1";')).toEqual([]);
  });

  it('解析新浪行情并计算涨跌', () => {
    const [q] = parseSinaQuotes(SINA_LINE);
    expect(q.code).toBe('600519');
    expect(q.change).toBeCloseTo(2.52, 2);
    expect(q.changePercent).toBeCloseTo(0.17, 2);
    expect(q.volumeLots).toBe(28976);
  });

  it('停牌（现价 0）用昨收兜底', () => {
    const [q] = parseSinaQuotes('var hq_str_sz000001="平安银行,0,10.00,0,0,0,0,0,0,0";');
    expect(q.price).toBe(10);
    expect(q.changePercent).toBe(0);
  });

  it('解析腾讯搜索（含 \\u 转义，过滤基金）', () => {
    const list = parseTencentSuggest(
      'v_hint="sh~000001~\\u4e0a\\u8bc1\\u6307\\u6570~szzs~ZS^sz~000001~\\u5e73\\u5b89\\u94f6\\u884c~payh~GP-A^jj~000001~\\u534e\\u590f~hx~KJ"',
    );
    expect(list).toEqual([
      { code: '000001', name: '上证指数', market: 1, type: '指数' },
      { code: '000001', name: '平安银行', market: 0, type: 'A股' },
    ]);
  });

  it('解析新浪搜索', () => {
    const list = parseSinaSuggest('var suggestvalue="贵州茅台,11,600519,sh600519,贵州茅台,,贵州茅台,99,1,ESG,,,;";');
    expect(list).toEqual([{ code: '600519', name: '贵州茅台', market: 1, type: 'A股' }]);
  });
});

describe('stockSources 回退逻辑', () => {
  const stocks = [{ code: '600519', market: 1, name: '贵州茅台' }];

  beforeEach(() => httpRequest.mockReset());

  it('腾讯成功时不请求新浪', async () => {
    httpRequest.mockResolvedValueOnce({ status: 200, body: tencentLine('600519', '贵州茅台', '1525.52', '1523.00') });
    const r = await fetchQuotesWithFallback(stocks);
    expect(r.source).toBe('tencent');
    expect(httpRequest).toHaveBeenCalledTimes(1);
  });

  it('腾讯失败时回退新浪（带 Referer）', async () => {
    httpRequest.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ status: 200, body: SINA_LINE });
    const r = await fetchQuotesWithFallback(stocks);
    expect(r.source).toBe('sina');
    expect(r.quotes).toHaveLength(1);
    expect(httpRequest.mock.calls[1][0].headers.Referer).toContain('sina');
  });

  it('搜索：腾讯无结果时回退新浪', async () => {
    httpRequest
      .mockResolvedValueOnce({ status: 200, body: 'v_hint="N"' })
      .mockResolvedValueOnce({
        status: 200,
        body: 'var suggestvalue="贵州茅台,11,600519,sh600519,贵州茅台,,,99,1,,,,";',
      });
    const list = await searchStocks('maotai');
    expect(list).toHaveLength(1);
  });
});
