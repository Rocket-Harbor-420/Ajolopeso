#!/usr/bin/env node
/**
 * Fixed-source public funding monitor for Ajolopeso.
 * Read-only: HTTPS GET to three hard-coded official ecosystem pages.
 * No user URL, credentials, writes, accounts, agents, or payment claims.
 */
import { createHash } from 'node:crypto';

const sources = [
  { name: 'Arbitrum Foundation grants', url: 'https://arbitrum.foundation/grants', host: 'arbitrum.foundation' },
  { name: 'Solana Foundation grants and funding', url: 'https://solana.org/grants-funding', host: 'solana.org' },
  { name: 'Base funding thesis', url: 'https://www.base.org/blog/request-for-builders-1', host: 'www.base.org' }
];
const maxBytes = 1_000_000;

function cleanHtml(html) {
  return html
    .replace(/<(script|style|svg|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/article|\/section)[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readBounded(response) {
  const declaredSize = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredSize) && declaredSize > maxBytes) return null;
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel('response size cap exceeded');
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

console.log('# Ajolopeso official funding-source scan\n');
console.log(`Observed: ${new Date().toISOString()}\n`);
console.log('> This is a public-source change monitor, not an eligibility decision or funding offer. Amounts are not treated as received or committed. A human must verify each opportunity’s current rules, dates, fit, costs, and terms before applying.\n');

for (const source of sources) {
  const parsed = new URL(source.url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== source.host) throw new Error(`Source allowlist mismatch: ${source.name}`);
  console.log(`## ${source.name}\n\nSource: <${source.url}> · GET only · ${source.host}`);
  try {
    const response = await fetch(source.url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
      headers: { 'user-agent': 'AjolopesoFundingSourceScout/1.0 (+https://github.com/Rocket-Harbor-420/Ajolopeso)' }
    });
    if (response.status >= 300 && response.status < 400) {
      console.log(`- Result: redirect refused (HTTP ${response.status}); review the new destination manually.\n`);
      continue;
    }
    const bytes = await readBounded(response);
    if (bytes === null) {
      console.log(`- Result: response exceeded ${maxBytes} byte limit; content not reported.\n`);
      continue;
    }
    const body = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const text = cleanHtml(body).slice(0, 12_000);
    const hash = createHash('sha256').update(bytes).digest('hex');
    console.log(`- HTTP status: ${response.status}`);
    console.log(`- Retrieved: ${new Date().toISOString()}`);
    console.log(`- Response bytes: ${bytes.byteLength}`);
    console.log('- SHA-256: ' + String.fromCharCode(96) + hash + String.fromCharCode(96));
    console.log('- Extract (first 12,000 normalized characters; incomplete and unreviewed):\n');
    console.log('~~~text');
    console.log(text || '(empty response)');
    console.log('~~~\n');
  } catch (error) {
    console.log(`- Fetch failed: ${String(error?.message || error).replace(/[\r\n\t]/g, ' ').slice(0, 300)}\n`);
  }
}

console.log('## Review checklist');
console.log('- Confirm a named program is active on the organizer’s own page.');
console.log('- Record eligibility, amount/currency, disbursement conditions, deadlines, deliverables, allowed costs, rights, exclusivity, and application effort.');
console.log('- Estimate probability only with stated evidence; keep applications and awards pending until money settles.');
console.log('- Record any realized payment separately with source, controlled recipient, proof, restrictions, and costs.');
