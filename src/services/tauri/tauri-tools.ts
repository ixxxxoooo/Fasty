// @author ixxxxoooo
// Tauri 桥接：JSON / 计算 / Base64 / Hash / 翻译工具

import type { ToolResult } from '@/types';
import { invoke } from '@tauri-apps/api/core';

/** 数学表达式计算 */
export async function calculate(expression: string): Promise<ToolResult> {
  return invoke('calculate', { expression });
}

/** 单位 / 温度 / 货币换算结果 */
export interface UnitConvertResult {
  input: string
  from_val: number
  from_unit: string
  results: string[]
}

/** 单位 / 温度 / 货币换算 */
export async function convertUnits(text: string): Promise<UnitConvertResult | null> {
  return invoke('convert_units', { text });
}
