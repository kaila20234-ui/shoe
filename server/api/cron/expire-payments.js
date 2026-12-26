import { timingSafeEqual } from 'node:crypto';
import { connectDatabase } from '../../src/config/db.js';
import { validateEnvironment } from '../../src/config/env.js';
import { expirePendingPayments } from '../../src/jobs/expirePendingPayments.js';

function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  const authorization = req.headers.authorization || '';
  const expected = `Bearer ${secret || ''}`;
  const actualBuffer = Buffer.from(authorization);
  const expectedBuffer = Buffer.from(expected);
  return Boolean(secret)
    && actualBuffer.length === expectedBuffer.length
    && timingSafeEqual(actualBuffer, expectedBuffer);
}

export default async function handler(req, res) {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });
  validateEnvironment();
  await connectDatabase();
  await expirePendingPayments(Number(process.env.PENDING_PAYMENT_EXPIRATION_MINUTES || 30));
  return res.status(200).json({ status: 'ok' });
}
