// Configuration and selection only. Payment verifiers still require agreement
// on the actual transaction and canonical block from both selected providers.
export function configuredRpcUrls(env) {
  const urls = [env.BASE_MAINNET_RPC_URL, env.BASE_MAINNET_RPC_FALLBACK_URL];
  if (env.BASE_MAINNET_RPC_SECOND_FALLBACK_URL) urls.push(env.BASE_MAINNET_RPC_SECOND_FALLBACK_URL);
  if (urls.some(url => typeof url !== 'string' || !/^https:\/\//i.test(url))) return null;
  try {
    const parsed = urls.map(url => new URL(url));
    if (parsed.some(url => url.protocol !== 'https:' || url.username || url.password) ||
        new Set(parsed.map(url => url.origin)).size !== urls.length) return null;
  } catch { return null; }
  return urls;
}

export function selectHealthyRpcPair(urls, checks) {
  if (!Array.isArray(urls) || !Array.isArray(checks) || urls.length !== checks.length) return null;
  const healthy = urls.filter((_, index) => checks[index]?.healthy === true);
  return healthy.length >= 2 ? healthy.slice(0, 2) : null;
}
