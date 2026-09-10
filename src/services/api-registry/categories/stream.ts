// @author ixxxxoooo
/** WebSocket / SSE / 流式命令 / 下载 / 测速 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const streamApi: Record<string, ApiDefinition> = {
  'ws.connect': {
    invoke: 'websocket_connect',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (url: string) => ({ url }),
  },
  'ws.send': {
    invoke: 'websocket_send',
    mapArgs: (id: string, message: string) => ({ id, message }),
  },
  'ws.close': {
    invoke: 'websocket_close',
    mapArgs: (id: string) => ({ id }),
  },
  'sse.connect': {
    invoke: 'sse_connect',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (url: string, headers?: Record<string, string>) => ({ url, headers }),
  },
  'sse.close': {
    invoke: 'sse_close',
    mapArgs: (id: string) => ({ id }),
  },
  'streamCommand': {
    invoke: 'stream_command',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (cmd: string, args?: string[]) => ({ cmd, args: args ?? [] }),
  },
  'streamCommandKill': {
    invoke: 'stream_command_kill',
    mapArgs: (id: string) => ({ id }),
  },
  'download.file': {
    invoke: 'download_file',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (url: string, savePath: string, headers?: Record<string, string>) => ({ url, savePath, headers }),
  },
  'download.pause': {
    invoke: 'download_pause',
    mapArgs: (id: string) => ({ id }),
  },
  'download.resume': {
    invoke: 'download_resume',
    mapArgs: (id: string) => ({ id }),
  },
  'download.cancel': {
    invoke: 'download_cancel',
    mapArgs: (id: string) => ({ id }),
  },
  'speedTest.download': {
    invoke: 'speed_test_download',
    injectPluginId: true,
    permission: 'network',
    mapArgs: (url: string, durationMs?: number) => ({ url, durationMs }),
  },
  'speedTest.upload': {
    invoke: 'speed_test_upload',
    injectPluginId: true,
    permission: 'network',
    mapArgs: (url: string, durationMs?: number) => ({ url, durationMs }),
  },
};

export const streamSdkMethods: SdkMethodMeta[] = [
  { method: 'ws.connect', path: 'ws.connect', params: ['url'] },
  { method: 'ws.send', path: 'ws.send', params: ['id', 'message'] },
  { method: 'ws.close', path: 'ws.close', params: ['id'] },
  { method: 'sse.connect', path: 'sse.connect', params: ['url', 'headers'] },
  { method: 'sse.close', path: 'sse.close', params: ['id'] },
  { method: 'streamCommand', path: 'streamCommand', params: ['cmd', 'args'] },
  { method: 'streamCommandKill', path: 'streamCommandKill', params: ['id'] },
  { method: 'download.file', path: 'download.file', params: ['url', 'savePath', 'headers'] },
  { method: 'download.pause', path: 'download.pause', params: ['id'] },
  { method: 'download.resume', path: 'download.resume', params: ['id'] },
  { method: 'download.cancel', path: 'download.cancel', params: ['id'] },
  { method: 'speedTest.download', path: 'speedTest.download', params: ['url', 'durationMs'] },
  { method: 'speedTest.upload', path: 'speedTest.upload', params: ['url', 'durationMs'] },
];
