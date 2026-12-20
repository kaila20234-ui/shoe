import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPaystackAuthorizationUrl, getSafeAssetUrl } from './assetUrlPolicy.js';

const pageOrigin = 'https://store.example.test';
const apiOrigin = 'https://api.example.test';
const allowedHosts = ['cdn.example.test'];

test('asset URLs allow same-origin, upload, and configured CDN assets only', () => {
  assert.equal(
    getSafeAssetUrl('/images/shoes.jpg', pageOrigin, apiOrigin, allowedHosts),
    `${pageOrigin}/images/shoes.jpg`,
  );
  assert.equal(
    getSafeAssetUrl('/uploads/images/shoe.jpg', pageOrigin, apiOrigin, allowedHosts),
    `${apiOrigin}/uploads/images/shoe.jpg`,
  );
  assert.equal(
    getSafeAssetUrl('https://cdn.example.test/models/shoe.glb', pageOrigin, apiOrigin, allowedHosts),
    'https://cdn.example.test/models/shoe.glb',
  );
});

test('asset URLs reject unsafe schemes, untrusted hosts, userinfo, and nonstandard ports', () => {
  for (const value of [
    'javascript:alert(1)',
    'https://attacker.example/image.png',
    'https://user@cdn.example.test/image.png',
    'https://cdn.example.test:8443/image.png',
    '//attacker.example/image.png',
    '/uploads/../../private/file',
  ]) {
    assert.equal(getSafeAssetUrl(value, pageOrigin, apiOrigin, allowedHosts), null, value);
  }
});

test('Paystack redirects accept only its HTTPS checkout host', () => {
  assert.equal(
    getPaystackAuthorizationUrl('https://checkout.paystack.com/example'),
    'https://checkout.paystack.com/example',
  );
  for (const value of [
    'http://checkout.paystack.com/example',
    'https://checkout.paystack.com.attacker.example/example',
    'https://attacker.example/checkout',
    'javascript:alert(1)',
  ]) {
    assert.equal(getPaystackAuthorizationUrl(value), null, value);
  }
});
