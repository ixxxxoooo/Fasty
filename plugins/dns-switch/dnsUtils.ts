// @author ixxxxoooo
// DNS 切换的纯函数：命令输出解析、延迟解析与色调判定

/** 延迟色调：快 / 一般 / 慢 / 超时 */
export type LatencyTone = 'ok' | 'warn' | 'bad';

/** 延迟分档阈值（毫秒） */
export const LATENCY_OK_MAX_MS = 50;
export const LATENCY_WARN_MAX_MS = 100;

/** 解析 `networksetup -listallnetworkservices` 输出 */
export function parseNetworkServices(stdout: string): string[] {
  return stdout
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('*') && !l.startsWith('An asterisk'));
}

/** 解析 `networksetup -getdnsservers` 输出（无自定义 DNS 时返回空数组） */
export function parseDnsServers(stdout: string): string[] {
  const text = stdout.trim();
  if (!text || text.includes('aren\'t any DNS Servers'))
    return [];
  return text
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
}

/** 从 `ping -c 1` 输出中取出往返毫秒数；解析失败返回 null */
export function parsePingMs(stdout: string): number | null {
  const match = stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);
  if (!match)
    return null;
  const ms = Number.parseFloat(match[1]);
  return Number.isFinite(ms) ? Math.round(ms) : null;
}

/** 按延迟分档 */
export function latencyTone(ms: number): LatencyTone {
  if (ms < LATENCY_OK_MAX_MS)
    return 'ok';
  if (ms < LATENCY_WARN_MAX_MS)
    return 'warn';
  return 'bad';
}

/** 校验并提取 IPv4 地址列表（逗号 / 空白分隔） */
export function parseIpv4List(raw: string): string[] {
  return raw
    .split(/[,，\s]+/)
    .map(s => s.trim())
    .filter(s => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(s));
}
