import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Accepts aggregate Sites table rows exported by an authorized operator.
// Clicks are events, and cannot establish unique visitors, orders or revenue.
export function summarizeFunnel(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.tables || typeof snapshot.tables !== 'object') {
    throw new Error('Expected a snapshot with a tables object.');
  }
  const campaigns = [];
  for (const [table, rows] of Object.entries(snapshot.tables)) {
    if (!Array.isArray(rows)) throw new Error(`Invalid rows for ${table}.`);
    for (const row of rows) {
      if (!row || typeof row.campaign !== 'string' || !Number.isSafeInteger(row.click_count) || row.click_count < 0) {
        throw new Error(`Invalid aggregate row for ${table}.`);
      }
      campaigns.push({ table, campaign: row.campaign, language: row.language ?? null,
        clicks: row.click_count, lastClickedAt: Number.isSafeInteger(row.last_clicked_at)
          ? new Date(row.last_clicked_at * 1000).toISOString() : null });
    }
  }
  return { observedAt: snapshot.observedAt ?? null, campaigns,
    clickEvents: campaigns.reduce((sum, row) => sum + row.clicks, 0),
    uniqueVisitors: null, qualifiedInquiries: null, sales: null, settledRevenue: null,
    note: 'Clics agregados acumulados. No identifican personas, consultas enviadas, ventas ni ingresos.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Usage: node report-marketing-funnel.mjs snapshot.json [report.json]');
  const report = summarizeFunnel(JSON.parse(await readFile(process.argv[2], 'utf8')));
  const output = JSON.stringify(report, null, 2) + '\n';
  if (process.argv[3]) await writeFile(process.argv[3], output, { flag: 'wx' });
  process.stdout.write(output);
}
