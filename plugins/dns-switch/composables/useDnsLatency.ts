// @author ixxxxoooo
// DNS 延迟测速：对各方案首个服务器执行一次 ping，结果以毫秒缓存（失败为 null）

import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { parsePingMs } from '../dnsUtils';

/** ping 总超时（秒） */
const PING_TIMEOUT_SEC = '2';

export function useDnsLatency() {
  /** 服务器 IP → 延迟毫秒；null 表示超时 / 失败 */
  const latencies = ref<Record<string, number | null>>({});
  const testing = ref(false);

  /** 测一个服务器 */
  async function pingOne(ip: string): Promise<number | null> {
    try {
      const result = await fasty.execCommand('ping', ['-c', '1', '-t', PING_TIMEOUT_SEC, ip]);
      return parsePingMs(result.stdout);
    }
    catch (e: unknown) {
      logger.debug('dns-switch', `ping ${ip} 失败`, e);
      return null;
    }
  }

  /** 并发测速全部服务器（去重） */
  async function testAll(servers: string[]): Promise<void> {
    if (testing.value)
      return;
    testing.value = true;
    try {
      const unique = [...new Set(servers)];
      const results = await Promise.all(unique.map(async ip => [ip, await pingOne(ip)] as const));
      latencies.value = { ...latencies.value, ...Object.fromEntries(results) };
    }
    finally {
      testing.value = false;
    }
  }

  return { latencies, testing, testAll };
}
