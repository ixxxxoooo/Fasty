// @author ixxxxoooo
/** 工具 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const toolsApi: Record<string, ApiDefinition> = {
  'tools.formatJson': {
    invoke: 'format_json',
    mapArgs: (input: string, indent?: number) => ({ input, indent: indent ?? 2 }),
  },
  'tools.base64Encode': {
    invoke: 'base64_encode',
    mapArgs: (input: string) => ({ input }),
  },
  'tools.base64Decode': {
    invoke: 'base64_decode',
    mapArgs: (input: string) => ({ input }),
  },
  'tools.computeHash': {
    invoke: 'compute_hash',
    mapArgs: (input: string, algorithm: string) => ({ input, algorithm }),
  },
  'tools.dictLookup': {
    invoke: 'dict_lookup',
    mapArgs: (word: string) => ({ word }),
  },
  'tools.dictSearch': {
    invoke: 'dict_search',
    mapArgs: (query: string, limit?: number) => ({ query, limit }),
  },
  'tools.convertUnits': {
    invoke: 'convert_units',
    mapArgs: (text: string) => ({ text }),
  },
  'tools.unitCatalog': {
    invoke: 'unit_catalog',
    mapArgs: () => ({}),
  },
  'tools.convertAll': {
    invoke: 'convert_all',
    mapArgs: (category: string, from: string, value: number) => ({ category, from, value }),
  },
  'tools.minifyJson': {
    invoke: 'minify_json',
    mapArgs: (input: string) => ({ input }),
  },
  'tools.calculate': {
    invoke: 'calculate',
    mapArgs: (expression: string) => ({ expression }),
  },
  'tools.translateText': {
    invoke: 'translate_text',
    mapArgs: (text: string, from: string, to: string) => ({ text, from, to }),
  },
};

export const toolsSdkMethods: SdkMethodMeta[] = [
  { method: 'tools.formatJson', path: 'tools.formatJson', params: ['input', 'indent'] },
  { method: 'tools.base64Encode', path: 'tools.base64Encode', params: ['input'] },
  { method: 'tools.base64Decode', path: 'tools.base64Decode', params: ['input'] },
  { method: 'tools.computeHash', path: 'tools.computeHash', params: ['input', 'algorithm'] },
  { method: 'tools.dictLookup', path: 'tools.dictLookup', params: ['word'] },
  { method: 'tools.dictSearch', path: 'tools.dictSearch', params: ['query', 'limit'] },
  { method: 'tools.convertUnits', path: 'tools.convertUnits', params: ['text'] },
  { method: 'tools.unitCatalog', path: 'tools.unitCatalog', params: [] },
  { method: 'tools.convertAll', path: 'tools.convertAll', params: ['category', 'from', 'value'] },
  { method: 'tools.minifyJson', path: 'tools.minifyJson', params: ['input'] },
  { method: 'tools.calculate', path: 'tools.calculate', params: ['expression'] },
  { method: 'tools.translateText', path: 'tools.translateText', params: ['text', 'from', 'to'] },
];
