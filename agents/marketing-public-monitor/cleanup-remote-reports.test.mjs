import test from 'node:test';
import assert from 'node:assert/strict';
import { selectExpiredRuns } from './cleanup-remote-reports.mjs';

test('selects every completed prior-day report regardless of count', () => {
  const old = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, display_title: 'Ajolopeso marketing report v2', status: 'completed', created_at: '2026-12-21T23:59:59Z' }));
  const keep = [{ id: 21, status: 'completed', created_at: '2026-12-22T00:00:00Z' },
    { id: 22, status: 'in_progress', created_at: '2026-12-21T12:00:00Z' },
    { id: 23, status: 'completed', created_at: 'invalid' }];
  assert.deepEqual(selectExpiredRuns([...old, ...keep], new Date('2026-12-22T01:00:00Z')), old);
});
