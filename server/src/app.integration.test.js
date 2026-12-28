import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { after, before, test } from 'node:test';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import app from './app.js';
import { config } from './config/env.js';
import { uploadsDirectory } from './config/uploads.js';
import { AuditLog, MaintenanceSetting, Order, Transaction, User } from './models/index.js';
import { protectedRouteGroups } from './routes.js';
import { setGuestOrderCookie } from './modules/payments/guestOrderCookie.js';

const webhookSecret = 'express-webhook-integration-test-secret';
const jwtSecret = 'express-upload-integration-test-secret';
let server;
let origin;
let previousSecret;
let previousJwtSecret;
let previousSmtpHost;
let previousMailFrom;

before(async () => {
  previousSecret = process.env.PAYSTACK_SECRET_KEY;
  previousJwtSecret = process.env.JWT_SECRET;
  previousSmtpHost = process.env.SMTP_HOST;
  previousMailFrom = process.env.MAIL_FROM;
  process.env.PAYSTACK_SECRET_KEY = webhookSecret;
  process.env.JWT_SECRET = jwtSecret;
  delete process.env.SMTP_HOST;
  delete process.env.MAIL_FROM;
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

test('non-UUID uploads do not receive long-lived cache headers', async () => {
  const fileName = 'legacy-model-test.glb';
  const filePath = resolve(uploadsDirectory, 'models', fileName);
  await mkdir(resolve(uploadsDirectory, 'models'), { recursive: true });
  await writeFile(filePath, Buffer.from('not a GLB'));
  try {
    const response = await fetch(`${origin}/uploads/models/${fileName}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /max-age=0/);
    assert.doesNotMatch(response.headers.get('cache-control'), /immutable/);
  } finally {
    await unlink(filePath);
  }
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  if (previousSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
  else process.env.PAYSTACK_SECRET_KEY = previousSecret;
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
  if (previousSmtpHost === undefined) delete process.env.SMTP_HOST;
  else process.env.SMTP_HOST = previousSmtpHost;
  if (previousMailFrom === undefined) delete process.env.MAIL_FROM;
  else process.env.MAIL_FROM = previousMailFrom;
});

test('Express Paystack webhook marks a valid payment paid and handles repeated delivery idempotently', async (t) => {
  const reference = 'SS-20261114-10203';
  const amount = 12500;
  let currentOrder = {
    orderNumber: reference,
    total: amount,
    paymentMethod: 'paystack',
    paymentStatus: 'unpaid',
    status: 'pending_payment',
    statusHistory: [],
    customerEmail: 'customer@example.com',
  };
  const orderLookup = t.mock.method(Order, 'findOne', async () => currentOrder);
  const orderUpdate = t.mock.method(Order, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.orderNumber, reference);
    assert.equal(filter.status, 'pending_payment');
    assert.equal(filter.paymentStatus, 'unpaid');
    currentOrder = {
      ...currentOrder,
      ...update.$set,
      statusHistory: [...currentOrder.statusHistory, update.$push.statusHistory],
    };
    return currentOrder;
  });
  const transactionUpdate = t.mock.method(Transaction, 'updateOne', async () => ({ matchedCount: 1, modifiedCount: 1 }));
  t.mock.method(console, 'info', () => {});
  const body = Buffer.from(JSON.stringify({
    event: 'charge.success',
    data: { reference, amount, currency: 'NGN' },
  }));
  const signature = createHmac('sha512', webhookSecret).update(body).digest('hex');
  const deliver = () => fetch(`${origin}/api/payments/paystack/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-paystack-signature': signature },
    body,
  });
  const response = await deliver();
  const repeated = await deliver();

  assert.equal(response.status, 200);
  assert.equal(repeated.status, 200);
  assert.equal(currentOrder.status, 'paid');
  assert.equal(currentOrder.paymentStatus, 'paid');
  assert.equal(currentOrder.statusHistory.filter(({ status }) => status === 'paid').length, 1);
  assert.equal(orderLookup.mock.callCount(), 2);
  assert.equal(orderUpdate.mock.callCount(), 1);
  assert.equal(transactionUpdate.mock.callCount(), 2);
});

test('Express Paystack webhook rejects a bad signature', async () => {
  const body = Buffer.from(JSON.stringify({
    event: 'integration.test',
    data: { reference: 'webhook-integration-test', amount: 1 },
  }));
  const response = await fetch(`${origin}/api/payments/paystack/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-paystack-signature': 'bad-signature',
    },
    body,
  });

  assert.equal(response.status, 401);
});

test('refresh and logout endpoints are POST-only', async (t) => {
  t.mock.method(MaintenanceSetting, 'findById', async () => ({ enabled: false }));
  const refreshResponse = await fetch(`${origin}/api/auth/refresh`);
  const logoutResponse = await fetch(`${origin}/api/auth/logout`);
  assert.equal(refreshResponse.status, 404);
  assert.equal(logoutResponse.status, 404);
});

test('malformed product IDs and payment references are rejected before database access', async (t) => {
  t.mock.method(MaintenanceSetting, 'findById', async () => ({ enabled: false }));
  const productResponse = await fetch(`${origin}/api/products/not_a_valid_slug`);
  const paymentResponse = await fetch(`${origin}/api/payments/guest-verify/not-a-reference`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });

  assert.equal(productResponse.status, 400);
  assert.equal(paymentResponse.status, 400);
});

test('guest payment verification reads its access token only from the scoped cookie', async (t) => {
  t.mock.method(MaintenanceSetting, 'findById', async () => ({ enabled: false }));
  const reference = 'SS-20261114-10203';
  const token = 'a'.repeat(64);
  const guestOrder = {
    orderNumber: reference,
    paymentMethod: 'paystack',
    paymentStatus: 'paid',
    guestAccessTokenHash: createHash('sha256').update(token).digest('hex'),
    guestAccessTokenExpiresAt: new Date(Date.now() + 60_000),
    id: 'guest-order-id',
  };
  t.mock.method(Order, 'findOne', () => ({ select: async () => guestOrder }));
  const cookies = [];
  setGuestOrderCookie({
    cookie(name, value) {
      cookies.push(`${name}=${value}`);
    },
  }, reference, token);

  const response = await fetch(`${origin}/api/payments/guest-verify/${reference}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: cookies[0],
    },
    body: '{}',
  });
  const result = await response.json();
  const bodyTokenResponse = await fetch(`${origin}/api/payments/guest-verify/${reference}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });

  assert.equal(response.status, 200);
  assert.equal(result.data.orderNumber, reference);
  assert.equal(bodyTokenResponse.status, 200);
  assert.match(bodyTokenResponse.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(bodyTokenResponse.headers.get('set-cookie'), new RegExp(`Path=/api/payments/guest-verify/${reference}`));
});

test('JSON bodies over 100 KB return a generic 413 response', async () => {
  const body = JSON.stringify({ email: 'customer@example.com', padding: 'x'.repeat(110 * 1024) });
  const response = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  const result = await response.json();

  assert.equal(response.status, 413);
  assert.equal(result.error.code, 'PAYLOAD_TOO_LARGE');
  assert.equal(JSON.stringify(result).includes('stack'), false);
});

test('CORS permits only configured origins and credentials', async () => {
  const allowedOrigin = new URL(config.clientUrl).origin;
  const allowed = await fetch(`${origin}/api/health`, { headers: { origin: allowedOrigin } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), allowedOrigin);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');

  const denied = await fetch(`${origin}/api/health`, { headers: { origin: 'https://attacker.example' } });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('unknown routes return 404 without exposing stack details', async () => {
  const response = await fetch(`${origin}/not-a-real-endpoint`);
  const result = await response.json();

  assert.equal(response.status, 404);
  assert.equal(result.error.code, 'NOT_FOUND');
  assert.equal(JSON.stringify(result).includes('stack'), false);
  assert.equal(JSON.stringify(result).includes('app.integration.test.js'), false);
});

test('Content Security Policy permits same-origin Draco assets and Draco workers', async () => {
  const response = await fetch(`${origin}/api/health`);
  const policy = response.headers.get('content-security-policy');

  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /script-src 'self'/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|wasm-unsafe-eval/);
  assert.match(policy, /connect-src 'self' https:\/\/api\.paystack\.co https:\/\/checkout\.paystack\.com/);
  assert.match(policy, /img-src 'self' data:/);
  assert.match(policy, /style-src 'self'/);
  assert.match(policy, /worker-src 'self' blob:/);
  assert.match(response.headers.get('strict-transport-security'), /includeSubDomains; preload/);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(response.headers.get('permissions-policy'), /camera=\(\)/);
  assert.match(response.headers.get('permissions-policy'), /payment=\(\)/);
});

test('maintenance mode blocks storefront APIs and remains manageable by admins', async (t) => {
  let enabled = false;
  t.mock.method(MaintenanceSetting, 'findById', async () => ({ enabled }));
  t.mock.method(MaintenanceSetting, 'findByIdAndUpdate', async (_id, update) => {
    enabled = update.$set.enabled;
    return { enabled };
  });
  configureUser(t, 'admin');
  t.mock.method(AuditLog, 'create', async () => ({ id: 'audit-maintenance-test' }));

  const statusResponse = await fetch(`${origin}/api/maintenance/status`);
  assert.deepEqual((await statusResponse.json()).data, { enabled: false });

  const unauthorizedUpdateResponse = await fetch(`${origin}/api/admin/settings/maintenance`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(unauthorizedUpdateResponse.status, 401);
  assert.equal(enabled, false);

  const updateResponse = await fetch(`${origin}/api/admin/settings/maintenance`, {
    method: 'PATCH',
    headers: {
      authorization: `Bearer ${uploadToken('maintenance-admin')}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(updateResponse.status, 200);
  assert.deepEqual((await updateResponse.json()).data, { enabled: true });

  const storefrontResponse = await fetch(`${origin}/api/products`);
  assert.equal(storefrontResponse.status, 503);
  assert.equal((await storefrontResponse.json()).error.code, 'MAINTENANCE_MODE');

  const healthResponse = await fetch(`${origin}/api/health`);
  assert.equal(healthResponse.status, 200);

  const adminSettingsResponse = await fetch(`${origin}/api/admin/settings/maintenance`, {
    headers: { authorization: `Bearer ${uploadToken('maintenance-admin')}` },
  });
  assert.equal(adminSettingsResponse.status, 200);
  assert.deepEqual((await adminSettingsResponse.json()).data, { enabled: true });
});

function configureUser(t, role) {
  t.mock.method(User, 'findById', async (id) => ({
    id: String(id),
    name: 'Upload test user',
    role,
    isActive: true,
    toJSON() {
      return { id: this.id, name: this.name, role: this.role, isActive: this.isActive };
    },
  }));
}

function uploadToken(subject) {
  return jwt.sign({ sub: subject, ver: 0 }, jwtSecret, { algorithm: 'HS256' });
}

function protectedRouteRequests() {
  return protectedRouteGroups.flatMap(({ prefix, router: protectedRouter, roles }) => (
    protectedRouter.stack.flatMap((layer) => {
      if (!layer.route) return [];
      const path = layer.route.path.replace(/:([A-Za-z0-9_]+)/g, (_match, name) => (
        name === 'reference' ? 'CS-20261220-12345' : '000000000000000000000000'
      ));
      return Object.keys(layer.route.methods)
        .filter((method) => method !== 'head')
        .map((method) => ({
          method: method.toUpperCase(),
          path: `/api${prefix}${path}`,
          roles,
        }));
    })
  ));
}

async function requestProtectedRoute(route, token) {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  if (['POST', 'PUT', 'PATCH'].includes(route.method)) {
    headers['content-type'] = 'application/json';
  }
  return fetch(`${origin}${route.path}`, {
    method: route.method,
    headers,
    ...(['POST', 'PUT', 'PATCH'].includes(route.method) ? { body: '{}' } : {}),
  });
}

test('every registered admin and owner route enforces its staff role', async (t) => {
  t.mock.method(MaintenanceSetting, 'findById', async () => ({ enabled: false }));
  const previousBufferTimeout = mongoose.get('bufferTimeoutMS');
  mongoose.set('bufferTimeoutMS', 1);
  t.after(() => mongoose.set('bufferTimeoutMS', previousBufferTimeout));
  t.mock.method(console, 'error', () => {});
  const requests = protectedRouteRequests();
  assert.ok(requests.length > 0);
  let activeRole = 'customer';
  t.mock.method(User, 'findById', async (id) => ({
    id: String(id),
    name: 'Protected route test user',
    role: activeRole,
    isActive: true,
    toJSON() {
      return { id: this.id, name: this.name, role: this.role, isActive: this.isActive };
    },
  }));

  for (const route of requests) {
    const unauthenticated = await requestProtectedRoute(route);
    assert.equal(unauthenticated.status, 401, `${route.method} ${route.path} without a token`);
  }

  const customerToken = uploadToken('protected-route-customer');
  for (const route of requests) {
    const customerResponse = await requestProtectedRoute(route, customerToken);
    assert.equal(customerResponse.status, 403, `${route.method} ${route.path} with a customer token`);
  }

  for (const role of ['admin', 'owner']) {
    activeRole = role;
    const token = uploadToken(`protected-route-${role}`);
    for (const route of requests.filter(({ roles }) => !roles.includes(role))) {
      const response = await requestProtectedRoute(route, token);
      assert.equal(response.status, 403, `${route.method} ${route.path} with a ${role} token`);
    }
  }

  const staffRoles = [...new Set(requests.flatMap(({ roles }) => roles))];
  for (const role of staffRoles) {
    activeRole = role;
    const staffToken = uploadToken(`protected-route-${role}`);
    for (const route of requests.filter(({ roles }) => roles.includes(role))) {
      const staffResponse = await requestProtectedRoute(route, staffToken);
      assert.notEqual(staffResponse.status, 401, `${route.method} ${route.path} rejected ${role}`);
      assert.notEqual(staffResponse.status, 403, `${route.method} ${route.path} rejected ${role}`);
    }
  }
});

function uploadForm(fileName, contentType, content) {
  const form = new FormData();
  form.append('model', new Blob([content], { type: contentType }), fileName);
  return form;
}

function makeValidGlb() {
  const json = Buffer.from('{"asset":{"version":"2.0"}}');
  const paddedJson = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  Buffer.from('glTF').copy(header);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + paddedJson.length, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(paddedJson.length, 0);
  chunkHeader.write('JSON', 4, 4, 'ascii');
  return Buffer.concat([header, chunkHeader, paddedJson]);
}

test('admin can upload and retrieve a valid GLB model', async (t) => {
  configureUser(t, 'admin');
  t.mock.method(AuditLog, 'create', async () => ({ id: 'audit-upload-test' }));
  const content = makeValidGlb();
  const response = await fetch(`${origin}/api/admin/uploads/model`, {
    method: 'POST',
    headers: { authorization: `Bearer ${uploadToken('upload-admin')}` },
    body: uploadForm('shoe.glb', 'model/gltf-binary', content),
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.match(result.data.url, /^\/uploads\/models\/[0-9a-f-]{36}\.glb$/i);
  const filePath = resolve(uploadsDirectory, 'models', basename(result.data.url));
  try {
    const clientOrigin = new URL(config.clientUrl).origin;
    const apiResponse = await fetch(`${origin}/api/health`, {
      headers: { origin: clientOrigin },
    });
    const storedResponse = await fetch(`${origin}${result.data.url}`, {
      headers: { origin: clientOrigin },
    });
    assert.equal(storedResponse.status, 200);
    for (const header of [
      'access-control-allow-origin',
      'access-control-allow-credentials',
      'access-control-allow-headers',
      'access-control-allow-methods',
      'vary',
    ]) {
      assert.equal(storedResponse.headers.get(header), apiResponse.headers.get(header), header);
    }
    assert.equal(storedResponse.headers.get('content-type'), 'model/gltf-binary');
    assert.equal(storedResponse.headers.get('x-content-type-options'), 'nosniff');
    assert.match(storedResponse.headers.get('content-security-policy'), /default-src 'none'/);
    assert.match(storedResponse.headers.get('content-disposition'), /^attachment;/);
    assert.match(storedResponse.headers.get('cache-control'), /max-age=31536000/);
    assert.deepEqual(Buffer.from(await storedResponse.arrayBuffer()), content);
  } finally {
    await unlink(filePath);
  }
});

test('GLB upload rejects an unsupported content type', async (t) => {
  configureUser(t, 'admin');
  const response = await fetch(`${origin}/api/admin/uploads/model`, {
    method: 'POST',
    headers: { authorization: `Bearer ${uploadToken('upload-admin')}` },
    body: uploadForm('shoe.glb', 'text/plain', Buffer.from('glTF')),
  });

  assert.equal(response.status, 400);
});

test('GLB upload rejects files larger than 20 MB', async (t) => {
  configureUser(t, 'admin');
  const oversizedContent = Buffer.alloc(20 * 1024 * 1024 + 1);
  const response = await fetch(`${origin}/api/admin/uploads/model`, {
    method: 'POST',
    headers: { authorization: `Bearer ${uploadToken('upload-admin')}` },
    body: uploadForm('large.glb', 'application/octet-stream', oversizedContent),
  });

  assert.equal(response.status, 400);
  const result = await response.json();
  assert.equal(result.error.message, 'GLB model must be 20 MB or smaller');
});

test('non-admin users cannot upload GLB models', async (t) => {
  configureUser(t, 'customer');
  const response = await fetch(`${origin}/api/admin/uploads/model`, {
    method: 'POST',
    headers: { authorization: `Bearer ${uploadToken('upload-customer')}` },
    body: uploadForm('shoe.glb', 'model/gltf-binary', makeValidGlb()),
  });

  assert.equal(response.status, 403);
});
