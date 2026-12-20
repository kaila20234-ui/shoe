import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuditLog, User } from '../../models/index.js';
import { clearStaffAccountLockout } from './owner.service.js';

test('clearing a staff lockout resets the counters and writes an owner audit record', async (t) => {
  const staff = { id: 'staff-id', role: 'admin', loginFailureCount: 0 };
  const update = t.mock.method(User, 'findOneAndUpdate', async (filter, patch, options) => {
    assert.deepEqual(filter, { _id: 'staff-id', role: { $in: ['admin', 'owner'] } });
    assert.deepEqual(patch, { $set: { loginFailureCount: 0 }, $unset: { loginLockedUntil: 1 } });
    assert.deepEqual(options, { new: true });
    return staff;
  });
  let auditRecord;
  t.mock.method(AuditLog, 'create', async (record) => {
    auditRecord = record;
  });

  const result = await clearStaffAccountLockout({
    user: { id: 'owner-id', name: 'Store Owner', role: 'owner' },
  }, 'staff-id');

  assert.deepEqual(result, { id: 'staff-id', loginFailureCount: 0 });
  assert.equal(update.mock.callCount(), 1);
  assert.equal(auditRecord.action, 'staff.lockout.clear');
  assert.equal(auditRecord.actorRole, 'owner');
  assert.equal(auditRecord.entityId, 'staff-id');
});

test('clearing a lockout does not target customer accounts', async (t) => {
  t.mock.method(User, 'findOneAndUpdate', async () => null);
  t.mock.method(AuditLog, 'create', async () => {});

  await assert.rejects(
    clearStaffAccountLockout({
      user: { id: 'owner-id', name: 'Store Owner', role: 'owner' },
    }, 'customer-id'),
    (error) => error.status === 404,
  );
});
