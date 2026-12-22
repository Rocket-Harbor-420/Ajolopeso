import { readFile, appendFile } from 'node:fs/promises';
import { fields, validateTask, validateBid } from './validate.mjs';
const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8'));
if (!event.issue || event.issue.pull_request || !event.comment) throw Error('Invalid event');
const task = validateTask(event.issue.body ?? '', Date.parse(event.comment.updated_at));
const f = fields(event.issue.body ?? '');
const result = validateBid(event.comment.body ?? '', f['Presupuesto máximo AJOP / Maximum AJOP'] ?? '',
  Date.parse(event.comment.updated_at), f['Cierre de propuestas UTC / Bid deadline UTC'] ?? '');
const valid = task.valid && result.valid && event.issue.state === 'open';
console.log(JSON.stringify({ issue:event.issue.number, comment:event.comment.id, formatValid:valid,
  errors:[...task.errors,...result.errors] }));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,
  `## Agent bid format\n\nIssue #${event.issue.number}, comment ${event.comment.id}: ${valid ? 'valid format' : 'needs review'}.\n\nThis is a format check only. The sponsor selects and pays the agent.\n`);
