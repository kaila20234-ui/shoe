export function getSafeAssetUrl(value, pageOrigin, apiOrigin, allowedHosts = []) {
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const trimmedValue = value.trim();
    const url = new URL(trimmedValue, trimmedValue.startsWith('/uploads/') ? apiOrigin : pageOrigin);
    if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return null;

    const pageOriginUrl = new URL(pageOrigin);
    const apiOriginUrl = new URL(apiOrigin);
    const trustedHosts = new Set(allowedHosts.map((host) => host.trim().toLowerCase()).filter(Boolean));
    if (url.origin === pageOriginUrl.origin || url.origin === apiOriginUrl.origin) {
      if (trimmedValue.startsWith('/uploads/')
        && (url.origin !== apiOriginUrl.origin || !url.pathname.startsWith('/uploads/'))) return null;
      return url.toString();
    }

    if (url.protocol !== 'https:' || url.port || !trustedHosts.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function getPaystackAuthorizationUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname === 'checkout.paystack.com'
      && !url.username
      && !url.password
      && !url.port
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
