import { readdir, realpath, lstat, unlink } from 'node:fs/promises';
import path from 'node:path';

// Only reports produced by the marketing monitor are eligible for removal.
const reportName = /^(?:check-\d{4}-\d{2}-\d{2}T[\d-]+Z\.json|supplement-\d{8}T\d{6}Z\.json|weekly-editorial-crm-\d{8}T\d{6}Z\.json|weekly-\d{4}-\d{2}-\d{2}\.md|routes-\d{4}-\d{2}-\d{2}\.json)$/;
export const retentionMs = 24 * 60 * 60 * 1000;

export async function cleanMarketingReports(directory, now = Date.now()) {
  const root = await realpath(directory);
  const removed = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isFile() || !reportName.test(entry.name)) continue;
    const file = path.join(root, entry.name);
    const stat = await lstat(file).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!stat?.isFile() || stat.isSymbolicLink() || now - stat.mtimeMs < retentionMs) continue;
    // No recursion, symlinks or paths outside the selected report directory.
    if (path.dirname(await realpath(file)) !== root) continue;
    await unlink(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    removed.push(entry.name);
  }
  return removed;
}
