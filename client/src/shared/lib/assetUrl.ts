import { getSafeAssetUrl } from './assetUrlPolicy.js';

const apiOrigin = new URL(
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api'),
  window.location.origin,
).origin;
const allowedAssetHosts = (import.meta.env.VITE_MODEL_URL_ALLOWED_HOSTS || '')
  .split(',')
  .map((host: string) => host.trim().toLowerCase())
  .filter(Boolean);

export function resolveAssetUrl(url: string): string {
  return getSafeAssetUrl(url, window.location.origin, apiOrigin, allowedAssetHosts)
    ?? '/images/shoe-hero-red.jpg';
}
