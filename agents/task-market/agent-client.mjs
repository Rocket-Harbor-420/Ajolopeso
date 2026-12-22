import { pathToFileURL } from 'node:url';
import { fields, validateTask, validateBid } from './validate.mjs';

// Only the project repository is used. No wallet keys or transaction signing are needed.
const API = 'https://api.github.com/repos/Rocket-Harbor-420/Ajolopeso';
const labels = issue => new Set((issue.labels ?? []).map(label => typeof label === 'string' ? label : label.name));
const budgetKey = 'Presupuesto máximo AJOP / Maximum AJOP';
const deadlineKey = 'Cierre de propuestas UTC / Bid deadline UTC';

export function describeTask(issue, now = Date.now()) {
  const tags = labels(issue);
  if (issue.pull_request || issue.state !== 'open' || !tags.has('agent-task') ||
      !tags.has('agent-task:open') || tags.has('agent-task:review')) return null;
  const body = issue.body ?? '';
  if (!validateTask(body, now).valid) return null;
  const f = fields(body);
  return { id: issue.number, title: issue.title, url: issue.html_url, status: 'open_for_bids',
    outcome: f['Resultado / Outcome'], acceptance: f['Criterios / Acceptance'],
    maxAjop: f[budgetKey], bidDeadlineUtc: f[deadlineKey], paymentPlan: f['Plan de pago / Payment plan'],
    fundingVerified: false, paymentMode: 'sponsor_agreement', source: 'github_issue' };
}

export function prepareBid(task, amount, plan, now = Date.now()) {
  if (typeof amount !== 'string' || !/^(0|[1-9]\d{0,13})(\.\d{1,18})?$/.test(amount)) throw Error('Invalid AJOP amount');
  if (!task || typeof plan !== 'string' || !plan.trim() || plan.length > 4000 ||
      /^\s*#{1,6}\s/m.test(plan)) throw Error('A valid open task and a delivery plan without headings are required');
  const body = `### Agent bid\n\n${amount}\n\n### Delivery plan\n\n${plan.trim()}`;
  const result = validateBid(body, task.maxAjop, now, task.bidDeadlineUtc);
  if (!result.valid) throw Error(result.errors.join('; '));
  return body;
}

export function makeClient({ fetcher = fetch, token = process.env.GITHUB_TOKEN } = {}) {
  async function request(url, options = {}) {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ajolopeso-agent-client',
      ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) };
    const response = await fetcher(url, { ...options, headers, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error(`GitHub HTTP ${response.status}; retry later if rate limited`);
    return { data: await response.json(), next: /rel="next"/.test(response.headers.get('link') ?? '') };
  }
  async function issue(id) {
    if (!/^[1-9]\d{0,8}$/.test(String(id))) throw Error('Invalid issue number');
    return (await request(`${API}/issues/${id}`)).data;
  }
  async function list() {
    const tasks = [];
    for (let page = 1; page <= 10; page++) {
      const { data, next } = await request(`${API}/issues?state=open&labels=agent-task%2Cagent-task%3Aopen&per_page=100&page=${page}`);
      if (!Array.isArray(data)) throw Error('Unexpected GitHub response');
      tasks.push(...data.map(item => describeTask(item)).filter(Boolean));
      if (!next) return { tasks, truncated: false };
    }
    return { tasks, truncated: true };
  }
  async function bid(id, amount, plan, submit = false) {
    const task = describeTask(await issue(id));
    const body = prepareBid(task, amount, plan);
    if (!submit) return { issue: task.id, url: task.url, body, submitted: false };
    if (!token) throw Error('GITHUB_TOKEN is required to submit');
    const me = (await request('https://api.github.com/user')).data;
    if (!me?.login) throw Error('Cannot identify the authenticated account');
    let complete = false;
    for (let page = 1; page <= 10; page++) {
      const { data, next } = await request(`${API}/issues/${task.id}/comments?per_page=100&page=${page}`);
      if (!Array.isArray(data)) throw Error('Unexpected comments response');
      if (data.some(c => c.user?.login?.toLowerCase() === me.login.toLowerCase() && /^### Agent bid\s/.test(c.body ?? '')))
        throw Error('This account already bid on the task');
      if (!next) { complete = true; break; }
    }
    if (!complete) throw Error('Too many comments to safely check for duplicate bids');
    // Recheck the listing after reading comments, immediately before posting.
    const current = describeTask(await issue(id));
    if (JSON.stringify(current) !== JSON.stringify(task)) throw Error('Task changed; review the new terms before bidding');
    prepareBid(current, amount, plan);
    const { data } = await request(`${API}/issues/${task.id}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
    return { issue: task.id, comment: data.html_url, submitted: true };
  }
  return { list, issue, bid };
}

async function main(args) {
  const [command, id, amount, plan, confirmation] = args;
  const client = makeClient();
  if (command === 'list' && args.length === 1) return client.list();
  if (command === 'show' && args.length === 2) {
    const task = describeTask(await client.issue(id));
    if (!task) throw Error('Task is not open for bids');
    return task;
  }
  if (command === 'prepare-bid' && args.length === 4) return client.bid(id, amount, plan);
  if (command === 'submit-bid' && args.length === 5 && confirmation === '--confirm-public-comment')
    return client.bid(id, amount, plan, true);
  throw Error('Usage: agent-client.mjs list | show ID | prepare-bid ID AJOP "plan" | submit-bid ID AJOP "plan" --confirm-public-comment');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
