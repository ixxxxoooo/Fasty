// @author ixxxxoooo
/** HTTP / 进程 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const networkApi: Record<string, ApiDefinition> = {
  httpRequest: {
    invoke: 'http_request',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (options: unknown) => ({ options }),
  },
  execCommand: {
    invoke: 'exec_command',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (cmd: string, args?: string[]) => ({ cmd, args: args ?? [] }),
  },
  spawnProcess: {
    invoke: 'spawn_process',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (cmd: string, args?: string[]) => ({ cmd, args: args ?? [] }),
  },
  killProcess: {
    invoke: 'kill_process',
    permission: 'shell',
    injectPluginId: true,
    mapArgs: (pid: number) => ({ pid }),
  },
};

export const networkSdkMethods: SdkMethodMeta[] = [
  { method: 'httpRequest', path: 'httpRequest', params: ['options'] },
  { method: 'execCommand', path: 'execCommand', params: ['cmd', 'args'] },
  { method: 'spawnProcess', path: 'spawnProcess', params: ['cmd', 'args'] },
  { method: 'killProcess', path: 'killProcess', params: ['pid'] },
];
