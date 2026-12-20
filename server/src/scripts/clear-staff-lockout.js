import mongoose from 'mongoose';
import { loadEnv } from '../config/env.js';
import { connectDatabase } from '../config/db.js';
import { User } from '../models/index.js';
import { logger } from '../utils/logger.js';
import { clearStaffAccountLockout } from '../modules/owner/owner.service.js';

loadEnv();

async function main() {
  const [ownerId, staffId] = process.argv.slice(2);
  if (!/^[a-f\d]{24}$/i.test(ownerId || '') || !/^[a-f\d]{24}$/i.test(staffId || '')) {
    throw new Error('Usage: node src/scripts/clear-staff-lockout.js <owner-user-id> <staff-user-id>');
  }

  await connectDatabase();
  try {
    const owner = await User.findOne({ _id: ownerId, role: 'owner' });
    if (!owner) throw new Error('The actor must be an existing owner account');
    const cleared = await clearStaffAccountLockout({
      user: { id: owner.id, name: owner.name, role: owner.role },
    }, staffId);
    console.info(`Cleared login lockout for staff account ${cleared.id}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  logger.error('Could not clear staff login lockout.', error);
  process.exitCode = 1;
});
