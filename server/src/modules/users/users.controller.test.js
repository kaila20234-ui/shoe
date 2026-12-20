import assert from 'node:assert/strict';
import { test } from 'node:test';
import { User } from '../../models/index.js';
import ApiError from '../../utils/ApiError.js';
import { updateAddress } from './users.controller.js';

test('customer cannot update another customer address by ID', async (t) => {
  const customerId = '507f1f77bcf86cd799439011';
  const addressId = '507f1f77bcf86cd799439099';
  const findUser = t.mock.method(User, 'findOne', async (filter) => {
    assert.deepEqual(filter, { _id: customerId, role: 'customer' });
    return { addresses: [{ id: '507f1f77bcf86cd799439012' }] };
  });

  await assert.rejects(updateAddress({
    user: { id: customerId },
    params: { id: addressId },
    body: { label: 'Updated address' },
  }, {}), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 404);
    return true;
  });

  assert.equal(findUser.mock.callCount(), 1);
});
