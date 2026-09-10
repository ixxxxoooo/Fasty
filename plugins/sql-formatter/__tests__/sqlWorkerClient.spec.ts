// @author ixxxxoooo
import { expect, it, vi } from 'vitest';
import { createSqlWorkerClient } from '../sqlWorkerClient';

it('terminates superseded work and only returns the latest result', async () => {
  const workers: Array<{
    onmessage: ((event: MessageEvent) => void) | null
    onerror: (() => void) | null
    postMessage: ReturnType<typeof vi.fn>
    terminate: ReturnType<typeof vi.fn>
  }> = [];
  const client = createSqlWorkerClient(() => {
    const worker = { onmessage: null, onerror: null, postMessage: vi.fn(), terminate: vi.fn() };
    workers.push(worker);
    return worker as unknown as Worker;
  });
  const first = client
    .run({ sql: 'select 1', dialect: 'mysql', indent: 2, mode: 'format' })
    .catch(error => error.name);
  const second = client.run({ sql: 'select 2', dialect: 'mysql', indent: 2, mode: 'format' });
  workers[1].onmessage?.({ data: { result: 'SELECT 2' } } as MessageEvent);
  expect(await first).toBe('AbortError');
  expect(await second).toBe('SELECT 2');
  expect(workers[0].terminate).toHaveBeenCalled();
  client.dispose();
  expect(workers[1].terminate).toHaveBeenCalled();
});
