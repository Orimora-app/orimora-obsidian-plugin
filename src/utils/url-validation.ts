const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

/**
 * Returns a non-empty warning string when the URL would transmit the API key
 * unencrypted (plain HTTP to a non-loopback host). Returns `null` when the URL
 * is empty, invalid, HTTPS, or pointed at localhost.
 *
 * Used by the settings UI to display a red banner above the API-key input.
 */
export function httpWarningFor(url: string): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol === 'https:') return null;
  if (parsed.protocol !== 'http:') return null;

  // `URL.hostname` returns IPv6 addresses without brackets ("::1"), but we
  // also accept the bracketed form for tolerance with pasted URLs.
  if (LOCALHOST_HOSTS.has(parsed.hostname)) return null;
  if (parsed.hostname.endsWith('.localhost')) return null;

  return 'Plain HTTP detected — your API key will be transmitted unencrypted. Use HTTPS unless this is a private localhost setup.';
}
