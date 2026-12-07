import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NewsletterSubscriber, StoreSettings } from '../../models/index.js';
import { listSubscribers, subscribe } from './newsletter.service.js';

test('newsletter subscription stores the email once and treats duplicate emails idempotently', async (t) => {
  t.mock.method(StoreSettings, 'findById', async () => null);
  const updateOne = t.mock.method(NewsletterSubscriber, 'updateOne', async () => ({ upsertedCount: 1 }));

  await subscribe('shopper@example.com');

  assert.deepEqual(updateOne.mock.calls[0].arguments, [
    { email: 'shopper@example.com' },
    { $setOnInsert: { email: 'shopper@example.com' } },
    { upsert: true },
  ]);
});

test('newsletter subscription ignores a unique-index race but surfaces other database errors', async (t) => {
  t.mock.method(StoreSettings, 'findById', async () => null);
  let shouldFailWithDuplicate = true;
  t.mock.method(NewsletterSubscriber, 'updateOne', async () => {
    if (!shouldFailWithDuplicate) throw new Error('database unavailable');
    throw Object.assign(new Error('duplicate key'), { code: 11000 });
  });
  await assert.doesNotReject(() => subscribe('shopper@example.com'));

  shouldFailWithDuplicate = false;
  await assert.rejects(() => subscribe('shopper@example.com'), /database unavailable/);
});

test('newsletter signup is rejected when an admin has paused subscriptions', async (t) => {
  t.mock.method(StoreSettings, 'findById', async () => ({ newsletterEnabled: false }));
  const updateOne = t.mock.method(NewsletterSubscriber, 'updateOne', async () => ({ upsertedCount: 1 }));

  await assert.rejects(
    subscribe('shopper@example.com'),
    (error) => error.status === 403 && /signups are currently paused/i.test(error.message),
  );
  assert.equal(updateOne.mock.callCount(), 0);
});

test('admin subscriber listing paginates and escapes search input', async (t) => {
  const filter = { email: /test\+tag@example\.com/i };
  const records = [{ email: 'test+tag@example.com' }];
  const query = {
    sort(sortOrder) {
      assert.deepEqual(sortOrder, { createdAt: -1 });
      return this;
    },
    skip(count) {
      assert.equal(count, 20);
      return this;
    },
    limit(count) {
      assert.equal(count, 10);
      return Promise.resolve(records);
    },
  };
  const find = t.mock.method(NewsletterSubscriber, 'find', (actualFilter) => {
    assert.deepEqual(actualFilter, filter);
    return query;
  });
  const countDocuments = t.mock.method(NewsletterSubscriber, 'countDocuments', async () => 21);

  const result = await listSubscribers({ page: 3, limit: 10, q: 'test+tag@example.com' });

  assert.equal(find.mock.callCount(), 1);
  assert.deepEqual(countDocuments.mock.calls[0].arguments[0], filter);
  assert.equal(result.items, records);
  assert.deepEqual(result.meta, { page: 3, limit: 10, total: 21, totalPages: 3 });
});
