const uploadedModelUrlPattern = /^\/uploads\/models\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.glb$/i;

export function isValidModelUrl(value, allowedHosts = []) {
  if (typeof value !== 'string') return false;
  if (uploadedModelUrlPattern.test(value)) return true;

  try {
    const url = new URL(value);
    const trustedHosts = new Set(allowedHosts.map((host) => host.trim().toLowerCase()).filter(Boolean));
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && !url.port
      && trustedHosts.has(url.hostname.toLowerCase())
      && /\.(?:glb|gltf)$/i.test(url.pathname);
  } catch {
    return false;
  }
}
