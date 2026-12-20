import { User } from '../models/index.js';
import { logger } from '../utils/logger.js';

const intervalMilliseconds = 60 * 60 * 1000;

export async function deleteExpiredUnverifiedCustomers(now = new Date()) {
  const result = await User.deleteMany({
    role: 'customer',
    emailVerified: false,
    emailVerificationExpiresAt: { $lte: now },
  });
  return result.deletedCount;
}

export function startUnverifiedCustomerCleanupJob() {
  let running = false;
  const cleanup = async () => {
    if (running) return;
    running = true;
    try {
      const deletedCount = await deleteExpiredUnverifiedCustomers();
      if (deletedCount > 0) {
        console.info(`Removed ${deletedCount} expired unverified customer account(s)`);
      }
    } catch (error) {
      logger.error('Unverified customer cleanup job failed.', error);
    } finally {
      running = false;
    }
  };

  void cleanup();
  const timer = setInterval(cleanup, intervalMilliseconds);
  return () => clearInterval(timer);
}
