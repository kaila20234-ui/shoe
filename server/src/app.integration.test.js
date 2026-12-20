import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { after, before, test } from 'node:test';
import { unlink } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import app from './app.js';
import { uploadsDirectory } from './config/uploads.js';
import { AuditLog, MaintenanceSetting, Order, Transaction, User } from './models/index.js';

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

test('Content Security Policy permits same-origin Draco assets and Draco workers', async () => {
  const response = await fetch(`${origin}/api/health`);
  const policy = response.headers.get('content-security-policy');

  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(policy, /worker-src 'self' blob:/);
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

test('every admin and owner API route rejects requests without an authenticated session', async (t) => {
  t.mock.method(MaintenanceSetting, 'findById', async () => ({ enabled: false }));
  const protectedRoutes = [
    ['GET', '/api/admin/dashboard/summary'],
    ['GET', '/api/admin/settings'],
    ['PATCH', '/api/admin/settings'],
    ['GET', '/api/admin/settings/maintenance'],
    ['PATCH', '/api/admin/settings/maintenance'],
    ['GET', '/api/admin/products'],
    ['POST', '/api/admin/products'],
    ['PATCH', '/api/admin/products/product-id'],
    ['DELETE', '/api/admin/products/product-id'],
    ['PATCH', '/api/admin/products/product-id/stock'],
    ['GET', '/api/admin/inventory/low-stock'],
    ['POST', '/api/admin/uploads/image'],
    ['POST', '/api/admin/uploads/model'],
    ['GET', '/api/admin/orders'],
    ['GET', '/api/admin/orders/order-id'],
    ['PATCH', '/api/admin/orders/order-id/status'],
    ['GET', '/api/admin/delivery-zones'],
    ['POST', '/api/admin/delivery-zones'],
    ['PATCH', '/api/admin/delivery-zones/zone-id'],
    ['DELETE', '/api/admin/delivery-zones/zone-id'],
    ['GET', '/api/admin/discounts'],
    ['POST', '/api/admin/discounts'],
    ['PATCH', '/api/admin/discounts/discount-id'],
    ['DELETE', '/api/admin/discounts/discount-id'],
    ['GET', '/api/admin/reviews'],
    ['PATCH', '/api/admin/reviews/review-id'],
    ['GET', '/api/admin/returns'],
    ['PATCH', '/api/admin/returns/return-id'],
    ['GET', '/api/admin/newsletter/subscribers'],
    ['GET', '/api/admin/complaints'],
    ['GET', '/api/admin/complaints/reference'],
    ['PATCH', '/api/admin/complaints/reference/status'],
    ['POST', '/api/admin/complaints/reference/messages'],
    ['POST', '/api/admin/admins'],
    ['GET', '/api/admin/customers'],
    ['PATCH', '/api/admin/customers/customer-id/status'],
    ['GET', '/api/owner/transactions/export'],
    ['GET', '/api/owner/transactions/transaction-id'],
    ['GET', '/api/owner/transactions'],
    ['GET', '/api/owner/reports/summary'],
    ['GET', '/api/owner/reports/top-products'],
    ['GET', '/api/audit-logs'],
  ];

  for (const [method, path] of protectedRoutes) {
    const response = await fetch(`${origin}${path}`, { method });
    assert.ok(
      response.status === 401 || response.status === 403,
      `${method} ${path} returned ${response.status}`,
    );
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
    const clientOrigin = 'http://localhost:5173';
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
