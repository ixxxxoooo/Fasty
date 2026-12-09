// @author ixxxxoooo
/** 输入 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const inputApi: Record<string, ApiDefinition> = {
  pasteText: {
    invoke: 'paste_text',
    permission: 'clipboard.write',
    mapArgs: (text: string) => ({ text }),
  },
  pasteFile: {
    invoke: 'paste_file',
    permission: 'clipboard.write',
    mapArgs: (path: string) => ({ path }),
  },
  typeString: {
    invoke: 'type_string',
    permission: 'input.simulate',
    mapArgs: (text: string) => ({ text }),
  },
  simulatePaste: {
    invoke: 'simulate_paste',
    permission: 'input.simulate',
    mapArgs: (delayMs?: number) => ({ delay_ms: delayMs }),
  },
  getAccessibilityStatus: {
    invoke: 'get_accessibility_status',
    mapArgs: () => ({}),
  },
  requestAccessibilityPermission: {
    invoke: 'request_accessibility_permission',
    mapArgs: () => ({}),
  },
};

export const inputSdkMethods: SdkMethodMeta[] = [
  { method: 'pasteText', path: 'pasteText', params: ['text'] },
  { method: 'pasteFile', path: 'pasteFile', params: ['path'] },
  { method: 'typeString', path: 'typeString', params: ['text'] },
  { method: 'simulatePaste', path: 'simulatePaste', params: ['delayMs'] },
  { method: 'getAccessibilityStatus', path: 'getAccessibilityStatus', params: [] },
  { method: 'requestAccessibilityPermission', path: 'requestAccessibilityPermission', params: [] },
];
