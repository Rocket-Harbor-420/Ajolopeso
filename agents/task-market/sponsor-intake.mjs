import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { validateTask } from './validate.mjs';

const API = 'https://api.github.com/repos/Rocket-Harbor-420/Ajolopeso';
const sections = [
  ['outcome', 'Resultado / Outcome'], ['acceptance', 'Criterios / Acceptance'],
  ['maxAjop', 'Presupuesto máximo AJOP / Maximum AJOP'],
  ['deadlineUtc', 'Cierre de propuestas UTC / Bid deadline UTC'],
  ['paymentPlan', 'Plan de pago / Payment plan'],
];

// Produces a reviewable issue, without claiming funds are escrowed or moving assets.
export function prepareSponsorIssue(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid input');
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 180 || /[\r\n]/.test(title)) throw Error('Invalid title');
  const values = {};
  for (const [key] of sections) {
    const value = typeof input[key] === 'string' ? input[key].trim() : '';
    if (!value || value === '_No response_' || value.length > 4000 || /^\s*#{1,6}\s/m.test(value))
      throw Error(`Invalid ${key}`);
    values[key] = value;
  }
  const content = sections.map(([key, heading]) => `### ${heading}\n\n${values[key]}`).join('\n\n');
  const check = validateTask(content, now);
  if (!check.valid) throw Error(check.errors.join('; '));
  const digest = createHash('sha256').update(JSON.stringify([title, content])).digest('hex');
  return { title: `[Agent task] ${title.replace(/^\[Agent task\]\s*/i, '')}`,
    body: `<!-- ajolopeso-sponsor-intake:${digest} -->\n\n${content}`,
    labels: ['agent-task', 'agent-task:review'], digest };
}

export async function publishSponsorIssue(input, { token, confirm = false, fetcher = fetch, now = Date.now() } = {}) {
  const draft = prepareSponsorIssue(input, now);
  if (!confirm) return { published: false, draft };
  if (!token) throw Error('GITHUB_TOKEN is required to publish');
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ajolopeso-sponsor-intake',
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  async function request(url, options = {}) {
    const response = await fetcher(url, { ...options, headers, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error(`GitHub HTTP ${response.status}`);
    return { data: await response.json(), next: /rel="next"/.test(response.headers.get('link') ?? '') };
  }
  const { data: me } = await request('https://api.github.com/user');
  if (!/^[a-z0-9-]+$/i.test(me?.login ?? '')) throw Error('Cannot identify GitHub account');
  let checked = false;
  for (let page = 1; page <= 10; page++) {
    const { data, next } = await request(`${API}/issues?state=all&creator=${encodeURIComponent(me.login)}&per_page=100&page=${page}`);
    if (!Array.isArray(data)) throw Error('Unexpected GitHub response');
    const existing = data.find(issue => !issue.pull_request && issue.body?.includes(`ajolopeso-sponsor-intake:${draft.digest}`));
    if (existing) return { published: false, existing: existing.html_url, number: existing.number };
    if (!next) { checked = true; break; }
  }
  if (!checked) throw Error('Cannot complete duplicate check; inspect existing issues first');
  // A timeout after this request has an unknown outcome. Check GitHub before retrying.
  let result;
  try {
    result = await request(`${API}/issues`, { method: 'POST', body: JSON.stringify({
      title: draft.title, body: draft.body, labels: draft.labels,
    }) });
  } catch (error) {
    throw Error(`Issue creation not confirmed (${error.message}); inspect GitHub before retrying`);
  }
  if (!Number.isSafeInteger(result.data?.number) || !result.data?.html_url)
    throw Error('Issue creation not confirmed; inspect GitHub before retrying');
  const labels = new Set((result.data.labels ?? []).map(label => typeof label === 'string' ? label : label.name));
  return { published: true, number: result.data.number, url: result.data.html_url,
    reviewLabelsPresent: labels.has('agent-task') && labels.has('agent-task:review') && !labels.has('agent-task:open'),
    fundingVerified: false };
}

async function main(args) {
  if (args.length < 2 || args[0] !== '--input' || (args.length !== 2 &&
      !(args.length === 3 && args[2] === '--confirm-public-issue')))
    throw Error('Usage: sponsor-intake.mjs --input FILE.json [--confirm-public-issue]');
  const input = JSON.parse((await readFile(args[1], 'utf8')).replace(/^\uFEFF/, ''));
  return publishSponsorIssue(input, { token: process.env.GITHUB_TOKEN, confirm: args.length === 3 });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
