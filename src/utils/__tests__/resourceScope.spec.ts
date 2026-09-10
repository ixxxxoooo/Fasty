// @author ixxxxoooo
import { expect, it, vi } from 'vitest';
import { createResourceScope } from '../resourceScope';

it('disposes current and late resources exactly once', () => {
  const scope = createResourceScope();
  const current = vi.fn();
  const late = vi.fn();
  scope.add(current);
  scope.dispose();
  scope.dispose();
  scope.add(late);
  expect(current).toHaveBeenCalledTimes(1);
  expect(late).toHaveBeenCalledTimes(1);
  expect(scope.disposed).toBe(true);
});
