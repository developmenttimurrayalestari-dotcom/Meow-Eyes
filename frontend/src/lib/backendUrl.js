// A reverse proxy serves /api on either the bare host or its www alias.
// Keep explicit API domains, ports and path prefixes for other deployments.
export function backendBaseUrl(configured = process.env.REACT_APP_BACKEND_URL || '',
  currentOrigin = typeof window !== 'undefined' ? window.location.origin : '') {
  const value = String(configured || '').trim().replace(/\/+$/, '');
  if (!value) return '';
  try {
    const target = new URL(value), current = new URL(currentOrigin);
    if (['http:', 'https:'].includes(current.protocol) &&
        target.protocol === current.protocol && target.port === current.port &&
        target.hostname.replace(/^www\./, '') === current.hostname.replace(/^www\./, '') &&
        target.pathname === '/' && !target.search && !target.hash && !target.username && !target.password) return '';
  } catch { /* Relative prefixes and offline contexts retain their configured base. */ }
  return value;
}
