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
};

export const toolsSdkMethods: SdkMethodMeta[] = [
  { method: 'tools.formatJson', path: 'tools.formatJson', params: ['input', 'indent'] },
  { method: 'tools.base64Encode', path: 'tools.base64Encode', params: ['input'] },
  { method: 'tools.base64Decode', path: 'tools.base64Decode', params: ['input'] },
  { method: 'tools.computeHash', path: 'tools.computeHash', params: ['input', 'algorithm'] },
];
