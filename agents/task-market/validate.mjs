import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function fields(body = '') {
  const result = {};
  for (const part of body.split(/^### /m).slice(1)) {
    const [heading, ...lines] = part.split('\n');
    result[heading.trim()] = lines.join('\n').trim();
  }
  return result;
}

export function validateTask(body, now = Date.now()) {
  const f = fields(body);
  const required = ['Resultado / Outcome','Criterios / Acceptance','Presupuesto máximo AJOP / Maximum AJOP',
    'Cierre de propuestas UTC / Bid deadline UTC','Plan de pago / Payment plan'];
  const errors = required.filter(k => !f[k] || f[k] === '_No response_').map(k => `Missing ${k}`);
  const budget = f[required[2]] ?? '';
  if (!/^(0|[1-9]\d{0,13})(\.\d{1,18})?$/.test(budget) || !/[1-9]/.test(budget)) errors.push('Invalid AJOP budget');
  const deadline = f[required[3]] ?? '';
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(deadline) ||
      !Number.isFinite(Date.parse(deadline)) || Date.parse(deadline) <= now ||
      new Date(Date.parse(deadline)).toISOString().replace('.000Z','Z') !== deadline) errors.push('Invalid or expired UTC deadline');
  return { valid: errors.length === 0, errors };
}

export function validateBid(body, maxBudget, now, deadline) {
  if (!body.startsWith('### Agent bid')) return { valid:false, errors:['Missing Agent bid heading'] };
  const f = fields(body);
  const amount = f['Agent bid']?.trim() ?? '';
  const parts = s => { const [a,b=''] = s.split('.'); return BigInt(a)*10n**18n + BigInt(b.padEnd(18,'0') || '0'); };
  const number = /^(0|[1-9]\d{0,13})(\.\d{1,18})?$/;
  const errors = [];
  if (!number.test(amount) || !number.test(maxBudget) || parts(amount) <= 0n || parts(amount) > parts(maxBudget)) errors.push('Invalid bid amount');
  if (!f['Delivery plan'] || f['Delivery plan'] === '_No response_') errors.push('Missing delivery plan');
  if (!Number.isFinite(Date.parse(deadline)) || now >= Date.parse(deadline)) errors.push('Bidding closed');
  return { valid:errors.length === 0, errors };
}

async function run() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8'));
  const issue = event.issue;
  if (!issue || issue.pull_request || !issue.labels?.some(l => l.name === 'agent-task')) return;
  const result = validateTask(issue.body ?? '');
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !Number.isSafeInteger(issue.number)) throw Error('Invalid context');
  const base = `https://api.github.com/repos/${repo}/issues/${issue.number}/labels`;
  const headers = { Authorization:`Bearer ${token}`, Accept:'application/vnd.github+json', 'Content-Type':'application/json' };
  const add = await fetch(base,{method:'POST',headers,body:JSON.stringify({labels:['agent-task:review']}),signal:AbortSignal.timeout(15000)});
  if (!add.ok) throw Error(`Label update HTTP ${add.status}`);
  if (issue.labels.some(l => l.name === 'agent-task:open')) {
    const del = await fetch(`${base}/${encodeURIComponent('agent-task:open')}`,{method:'DELETE',headers,signal:AbortSignal.timeout(15000)});
    if (!del.ok && del.status !== 404) throw Error(`Label removal HTTP ${del.status}`);
  }
  console.log(JSON.stringify(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
