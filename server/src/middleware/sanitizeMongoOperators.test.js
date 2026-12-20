import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeMongoOperators, sanitizeMongoOperatorKeys } from './sanitizeMongoOperators.js';

test('Mongo operator sanitizer recursively removes operator, dotted, and prototype keys', () => {
  const sanitized = sanitizeMongoOperatorKeys(JSON.parse(
    '{"email":"customer@example.com","$where":"this.isAdmin","profile.name":"attacker","nested":{"$gt":0,"safe":[{"$ne":null,"value":"ok"}]},"__proto__":{"polluted":true}}',
  ));

  assert.deepEqual(sanitized, {
    email: 'customer@example.com',
    nested: { safe: [{ value: 'ok' }] },
  });
  assert.equal({}.polluted, undefined);
});

test('request sanitizer processes body and query while preserving a success path', () => {
  const request = {
    body: { safe: 1, $set: { role: 'owner' } },
    query: { page: '1', 'where.name': 'x', $ne: 'value' },
  };
  let continued = false;

  sanitizeMongoOperators(request, {}, () => { continued = true; });

  assert.deepEqual(request.body, { safe: 1 });
  assert.deepEqual(request.query, { page: '1' });
  assert.equal(continued, true);
});
