#!/usr/bin/env node
// Fixed-scope scout for the public GitHub Actions runner. No credentials or user input.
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

async function observe(url) {
  try {
    const response = await fetch(url, {
      method: 'GET', redirect: 'error', credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'Ajolopeso-Kurama-Scout/1.0 (public-source hash monitor)' },
    });
    if (!response.ok) return { url, ok: false, status: response.status, error: 'http_status' };
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          return { url, ok: false, status: response.status, bytes, error: 'response_over_limit' };
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }
    const body = Buffer.concat(chunks);
    return { url, ok: true, status: response.status, bytes, sha256: sha256(body) };
  } catch (error) {
    return { url, ok: false, error: error?.name === 'TimeoutError' ? 'timeout' : 'request_failed' };
  }
}

const snapshot = {
  schema: 'harbor-public-scout-v1',
  agent: 'harbor-public-source-scout',
  observedAt: new Date().toISOString(),
  maxRequests: SOURCES.length,
  maxBytesPerResponse: MAX_BYTES,
  results: await Promise.all(SOURCES.map(observe)),
};

const serialized = JSON.stringify(snapshot);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `snapshot=${serialized}\n`);
console.log(serialized);
