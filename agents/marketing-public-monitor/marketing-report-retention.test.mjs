import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, utimes, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cleanMarketingReports, retentionMs } from './marketing-report-retention.mjs';

test('removes all expired reports and keeps recent and unrelated files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ajop-retention-'));
  try {
    const now = Date.now();
    const old = ['check-2026-12-19T10-00-00-000Z.json', 'weekly-2026-12-19.md',
      'routes-2026-12-19.json', 'supplement-20261219T100000Z.json'];
    const recent = 'check-2026-12-21T10-00-00-000Z.json';
    for (const name of [...old, recent, 'financial-evidence.json']) {
      await writeFile(path.join(dir, name), '{}');
      const time = new Date(old.includes(name) ? now - retentionMs - 1000 : now);
      await utimes(path.join(dir, name), time, time);
    }
    assert.deepEqual((await cleanMarketingReports(dir, now)).sort(), old.sort());
    assert.deepEqual((await readdir(dir)).sort(), [recent, 'financial-evidence.json'].sort());
    assert.deepEqual(await cleanMarketingReports(dir, now), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
