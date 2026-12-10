// @author ixxxxoooo
// 股票盯盘插件 — 类型定义

/** 自选股配置 */
export interface StockItem {
  /** 股票代码（如 600519） */
  code: string
  /** 市场标识: 1=沪, 0=深/创 */
  market: number
  /** 股票名称 */
  name: string
  /** 是否为内置指数（默认不可删除，但用户可选择删除） */
  builtin?: boolean
  /** 涨跌幅告警阈值（百分比，正值表示涨幅超此值告警） */
  alertThreshold?: number
  /** 是否已触发过告警（防止重复通知） */
  alerted?: boolean
}

/** 股票实时行情 */
export interface StockQuote {
  code: string
  name: string
  price: number
  change: number
  changePercent: number
  open: number
  high: number
  low: number
  preClose: number
  volume: string
  /** 是否已获取到数据 */
  loaded: boolean
}

/** 搜索建议项 */
export interface SuggestItem {
  code: string
  name: string
  market: number
  type: string
}

/** 分时图单点（slot 为相对 9:30 的交易分钟槽位 0~240） */
export interface IntradayPoint {
  slot: number
  price: number
}

/** 单只股票最近一个交易日的分时数据 */
export interface IntradaySeries {
  /** 交易日（YYYYMMDD，数据源未给出时为空串） */
  date: string
  points: IntradayPoint[]
}
