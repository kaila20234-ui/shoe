import { config } from '../config/env.js';

const uploadedModelUrlPattern = /^\/uploads\/models\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.glb$/i;

export function isValidProductModelUrl(value) {
  if (typeof value !== 'string') return false;
  if (uploadedModelUrlPattern.test(value)) return true;

  try {
    const url = new URL(value);
    const clientHostname = new URL(config.clientUrl).hostname.toLowerCase();
    const allowedHosts = new Set([clientHostname, ...config.modelAssetHosts]);
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && !url.port
      && allowedHosts.has(url.hostname.toLowerCase())
      && /\.(?:glb|gltf)$/i.test(url.pathname);
  } catch {
    return false;
  }
}
