// Remove only completed runs of the dedicated public marketing monitor.
// GitHub deletes the associated logs with each run. No artifact storage is used.
import { pathToFileURL } from 'node:url';

export function selectExpiredRuns(runs, now = new Date()) {
  const cutoff = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return runs.filter(run => run.display_title === 'Ajolopeso marketing report v2' &&
    Number.isSafeInteger(run.id) && run.status === 'completed' &&
    Number.isFinite(Date.parse(run.created_at)) && Date.parse(run.created_at) < cutoff);
}

async function main() {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo } = process.env;
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw Error('Missing GitHub context');
  const base = `https://api.github.com/repos/${repo}/actions`;
  async function request(url, method = 'GET') {
    const res = await fetch(url, { method, headers: {
      Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw Error(`GitHub ${method} returned HTTP ${res.status}`);
    return res;
  }
  const runs = [];
  // Collect pages before deleting, so pagination cannot skip entries.
  for (let page = 1; ; page++) {
    const response = await request(`${base}/workflows/marketing-public-monitor.yml/runs?per_page=100&page=${page}`);
    const data = await response.json();
    if (!Array.isArray(data.workflow_runs)) throw Error('Invalid workflow run list');
    runs.push(...data.workflow_runs);
    if (!response.headers.get('link')?.includes('rel="next"')) break;
  }
  const expired = selectExpiredRuns(runs);
  for (const run of expired) await request(`${base}/runs/${run.id}`, 'DELETE');
  console.log(JSON.stringify({ checked: runs.length, removed: expired.length, cutoff: 'UTC midnight' }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
