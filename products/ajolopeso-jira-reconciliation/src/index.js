import api, { route } from '@forge/api';
import Resolver from '@forge/resolver';
import { verifyPayment } from './verify.mjs';

const resolver = new Resolver();
const PROPERTY = 'ajolopeso.reconciliation.v1';
function issueId(context) {
  const id = context?.extension?.issue?.id;
  if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error('Jira issue context is unavailable.');
  return id;
}
resolver.define('load', async ({ context }) => {
  const id = issueId(context);
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${id}/properties/${PROPERTY}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Cannot read the issue property.');
  return (await response.json()).value;
});
resolver.define('verify', async ({ payload, context }) => {
  issueId(context);
  return verifyPayment(payload, api.fetch.bind(api));
});
resolver.define('save', async ({ payload, context }) => {
  const id = issueId(context);
  const proof = await verifyPayment(payload, api.fetch.bind(api));
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${id}/properties/${PROPERTY}`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(proof),
  });
  if (!response.ok) throw new Error('Jira did not allow saving this issue property.');
  return proof;
});
export const handler = resolver.getDefinitions();
