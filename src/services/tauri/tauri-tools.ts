// @author ixxxxoooo
// Tauri 桥接：JSON / 计算 / Base64 / Hash / 翻译工具

import type { ToolResult } from '@/types';
import { invoke } from '@tauri-apps/api/core';

/** JSON 格式化 */
export async function formatJson(input: string, indent?: number): Promise<ToolResult> {
  return invoke('format_json', { input, indent: indent ?? 2 });
}

/** JSON 压缩 */
export async function minifyJson(input: string): Promise<ToolResult> {
  return invoke('minify_json', { input });
}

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

/** Base64 编码 */
export async function base64Encode(input: string): Promise<ToolResult> {
  return invoke('base64_encode', { input });
}

/** Base64 解码 */
export async function base64Decode(input: string): Promise<ToolResult> {
  return invoke('base64_decode', { input });
}

/** 计算 Hash 值 */
export async function computeHash(input: string, algorithm: string): Promise<ToolResult> {
  return invoke('compute_hash', { input, algorithm });
}

/** 翻译文本 */
export async function translateText(text: string, from: string, to: string): Promise<string> {
  return invoke('translate_text', { text, from, to });
}
