import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cleanMarketingReports } from './marketing-report-retention.mjs';
import { marketPages, validateMarketContent } from './market-route-checks.mjs';

const origin = 'https://ajolopeso-proyecto.sunsetgull22.chatgpt.site';
const pages = [
  ['/', 'Ajolopeso'], ['/en.html', 'Ajolopeso'],
  ['/solana-quote-lab.html', 'Solana'], ['/solana-quote-lab-es.html', 'Solana'],
  ['/inversionistas.html', 'Ajolopeso'], ['/piloto.html', 'Odoo'],
  ...marketPages,
  ['/comprar-ajop-tareas.html', 'Preparar presupuesto en AJOP'],
  ['/buy-ajop-for-tasks.html', 'Prepare an AJOP budget'], ['/ajop-task-purchase.js', 'quotePurchase'],
  ['/pilot.html', 'Odoo'], ['/brand/flujo-conciliacion-evm.svg', '<svg'],
];
const output = resolve(process.argv[2] || 'outputs/ajolopeso-marketing-checks');
await mkdir(output, { recursive: true });
const removed = await cleanMarketingReports(output);
const checks = [];
for (const [path, marker] of pages) {
  try {
    const response = await fetch(new URL(path, origin), {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2_000_000) {
        await reader.cancel();
        throw new Error('Response exceeds 2 MB');
      }
      chunks.push(Buffer.from(value));
    }
    const error = validateMarketContent(path, Buffer.concat(chunks).toString('utf8'), Array.isArray(marker) ? marker : [marker]);
    checks.push({ path, status: response.status, ok: !error, bytes, ...(error ? { error } : {}) });
  } catch (error) {
    checks.push({ path, ok: false, error: String(error.message ?? error) });
  }
}
const report = { checkedAt: new Date().toISOString(), origin, checks, removedReports: removed.length, paidCostMxn: 0 };
const name = `check-${report.checkedAt.replace(/[:.]/g, '-')}.json`;
await writeFile(resolve(output, name), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
// The dedicated workflow log is the remote report. Its run is removed by the daily cleanup.
if (process.env.GITHUB_ACTIONS === 'true') console.log(JSON.stringify(report));
const failures = checks.filter(check => !check.ok).map(check => check.path);
console.log(JSON.stringify({ checked: checks.length, failures, removedReports: removed.length }));
if (failures.length) process.exitCode = 1;
