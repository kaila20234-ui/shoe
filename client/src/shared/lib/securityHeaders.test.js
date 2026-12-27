import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

test('Vercel headers enforce the production client security policy', async () => {
  const configPath = fileURLToPath(new URL('../../../vercel.json', import.meta.url));
  const vercel = JSON.parse(await readFile(configPath, 'utf8'));
  const headers = vercel.headers.find((entry) => entry.source === '/(.*)').headers;
  const getHeader = (name) => headers.find((header) => header.key === name)?.value;
  const csp = getHeader('Content-Security-Policy');

  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /worker-src 'self' blob:/);
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /https:\/\/api\.cloudinary\.com/);
  assert.match(csp, /https:\/\/res\.cloudinary\.com/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  assert.equal(
    vercel.rewrites[0].destination,
    'https://shoe-zeta-nine.vercel.app/api/:path*',
    'API requests should be proxied through the storefront origin',
  );
  assert.equal(getHeader('X-Content-Type-Options'), 'nosniff');
  assert.equal(getHeader('Referrer-Policy'), 'no-referrer');
  assert.match(getHeader('Strict-Transport-Security'), /includeSubDomains; preload/);
  assert.match(getHeader('Permissions-Policy'), /camera=\(\)/);
  assert.match(getHeader('Permissions-Policy'), /payment=\(\)/);
});
