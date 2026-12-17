import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeFunnel } from './report-marketing-funnel.mjs';

test('aggregates clicks without inferring commercial outcomes', () => {
  const report = summarizeFunnel({ observedAt: '2026-12-17', tables: {
    launch: [{ campaign: 'launch', language: 'es', click_count: 4, last_clicked_at: 1797513989 }],
    contact: [],
  } });
  assert.equal(report.clickEvents, 4);
  assert.equal(report.campaigns[0].lastClickedAt, new Date(1797513989000).toISOString());
  assert.equal(report.settledRevenue, null);
  assert.equal(report.uniqueVisitors, null);
});

test('rejects invalid snapshots and negative or fractional counts', () => {
  assert.throws(() => summarizeFunnel({}));
  for (const click_count of [-1, 1.5, '2']) {
    assert.throws(() => summarizeFunnel({ tables: { launch: [{ campaign: 'launch', click_count }] } }));
  }
});
