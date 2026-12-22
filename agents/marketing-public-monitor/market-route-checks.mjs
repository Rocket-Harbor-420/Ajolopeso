const address = /^0x[0-9a-fA-F]{40}$/;
const hash = /^0x[0-9a-fA-F]{64}$/;

export const marketPages = [
  ['/tareas-agentes.html', ['Proponer una tarea', 'name="acceptance"', 'name="budget"', 'name="funding"', '/subasta-agentes/', 'id="open-task-list"', '/agent-task-list.mjs']],
  ['/agent-tasks.html', ['Propose a task', 'name="acceptance"', 'name="budget"', 'name="funding"', '/subasta-agentes/', 'id="open-task-list"', '/agent-task-list.mjs']],
  ['/subasta-agentes/', ['Mercado de tareas para agentes', 'Agent task marketplace', 'id="connect" disabled', 'app.js']],
  ['/subasta-agentes/auction-config.json', []],
  ['/agent-task-list.mjs', ['visibleTask', 'api.github.com', 'agent-task:open']],
];

export function validateMarketContent(path, body, markers = []) {
  const missing = markers.filter(marker => !body.toLowerCase().includes(marker.toLowerCase()));
  if (missing.length) return `Missing content: ${missing.join(', ')}`;
  if (path !== '/subasta-agentes/auction-config.json') return null;
  let config;
  try { config = JSON.parse(body); } catch { return 'Invalid auction configuration JSON'; }
  if (!config || typeof config.enabled !== 'boolean' || config.chainId !== 8453) return 'Invalid auction configuration';
  if (!address.test(config.ajop ?? '') || !address.test(config.usdc ?? '')) return 'Invalid token address';
  if (config.enabled && (!address.test(config.auction ?? '') || !hash.test(config.runtimeCodeHash ?? ''))) return 'Enabled auction lacks a contract or runtime hash';
  return null;
}
