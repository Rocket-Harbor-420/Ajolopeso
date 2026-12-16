#!/usr/bin/env node
// Independent fixed-scope second read. Compares hashes only; never interprets page content.
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';

const SOURCES = Object.freeze([
  'https://interledger.org/grant/call-for-papers/',
  'https://interledger.org/grant/education/nextgen/',
  'https://openpayments.dev/concepts/resources/',
]);
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const sha256 = value => createHash('sha256').update(value).digest('hex');

function validateSnapshot(snapshot) {
  if (snapshot?.schema !== 'harbor-public-scout-v1' || snapshot.agent !== 'harbor-public-source-scout' || !Array.isArray(snapshot.results) || snapshot.results.length !== SOURCES.length) {
    throw new Error('Scout snapshot schema or source count is invalid');
  }
  for (const [i, result] of snapshot.results.entries()) {
    if (result.url !== SOURCES[i] || typeof result.ok !== 'boolean') throw new Error('Scout snapshot contains an unexpected source');
    if (result.ok && (!/^[a-f0-9]{64}$/.test(result.sha256) || !Number.isInteger(result.bytes) || result.bytes < 0 || result.bytes > MAX_BYTES)) {
      throw new Error('Scout evidence fields are invalid');
    }
  }
}

async function independentlyRead(url) {
  try {
    const response = await fetch(url, {
      method: 'GET', redirect: 'error', credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'Ajolopeso-Kurama-Verifier/1.0 (independent public-source check)' },
    });
    if (!response.ok) return { ok: false, status: response.status, error: 'http_status' };
    const reader = response.body.getReader();
    let bytes = 0;
    const chunks = [];
    try {
      while (true) {
        const item = await reader.read();
        if (item.done) break;
        bytes += item.value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          return { ok: false, status: response.status, bytes, error: 'response_over_limit' };
        }
        chunks.push(Buffer.from(item.value));
      }
    } finally {
      reader.releaseLock();
    }
    return { ok: true, status: response.status, bytes, sha256: sha256(Buffer.concat(chunks)) };
  } catch (error) {
    return { ok: false, error: error?.name === 'TimeoutError' ? 'timeout' : 'request_failed' };
  }
}

const snapshot = JSON.parse(process.env.SCOUT_SNAPSHOT ?? 'null');
validateSnapshot(snapshot);
const checkedAt = new Date().toISOString();
const comparisons = [];
for (const [i, url] of SOURCES.entries()) {
  const scout = snapshot.results[i];
  if (!scout.ok) {
    comparisons.push({ url, comparison: 'scout_failed', scoutError: scout.error ?? 'unknown' });
    continue;
  }
  const verifier = await independentlyRead(url);
  if (!verifier.ok) comparisons.push({ url, comparison: 'verify_failed', verifierError: verifier.error ?? 'unknown', verifierStatus: verifier.status ?? null });
  else comparisons.push({ url, comparison: verifier.sha256 === scout.sha256 && verifier.bytes === scout.bytes ? 'match' : 'changed', scoutSha256: scout.sha256, verifierSha256: verifier.sha256, scoutBytes: scout.bytes, verifierBytes: verifier.bytes });
}

const report = { schema: 'kurama-public-verification-v1', agent: 'kurama', scoutObservedAt: snapshot.observedAt, verifierObservedAt: checkedAt, comparisons };
const table = ['| Fuente | Comparación | Scout SHA-256 | Kurama SHA-256 |', '|---|---|---|---|', ...comparisons.map(item => `| ${item.url} | ${item.comparison} | ${item.scoutSha256 ?? '—'} | ${item.verifierSha256 ?? '—'} |`)].join('\n');
const allMatch = comparisons.length === SOURCES.length && comparisons.every(item => item.comparison === 'match');
const summary = `## Kurama public-source verification\n\n- Scout observed: ${snapshot.observedAt}\n- Verifier observed: ${checkedAt}\n- Result: ${allMatch ? 'all fixed public sources match' : 'review required'}\n- No source page content was stored. Each response was limited to ${MAX_BYTES} bytes.\n\n${table}\n`;
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
else process.stdout.write(summary);
console.log(JSON.stringify(report));
if (!allMatch && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'verification=review_required\n');
if (!allMatch) process.exitCode = 1;
