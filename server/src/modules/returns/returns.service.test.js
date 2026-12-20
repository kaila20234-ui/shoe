import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Order } from '../../models/index.js';
import ApiError from '../../utils/ApiError.js';
import { createReturn } from './returns.service.js';

test('customer cannot create a return for another customer order', async (t) => {
  const userId = '507f1f77bcf86cd799439011';
  const orderId = '507f1f77bcf86cd799439099';
  const findOrder = t.mock.method(Order, 'findOne', async (filter) => {
    assert.deepEqual(filter, { _id: orderId, customerId: userId, status: 'delivered' });
    return null;
  });

  await assert.rejects(createReturn(userId, {
    orderId,
    items: [{ sku: 'SHOE-42', quantity: 1 }],
    reason: 'Wrong size',
  }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 404);
    return true;
  });

  assert.equal(findOrder.mock.callCount(), 1);
});
