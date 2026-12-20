import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import ApiError from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';

const passwordHashPrefix = 'sha256$';
const dummyPasswordHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);

export function assertPasswordLength(password, role = 'customer') {
  const minimumLength = role === 'admin' || role === 'owner' ? 12 : 8;
  if (typeof password !== 'string' || password.length < minimumLength || password.length > 128) {
    throw new ApiError(400, 'VALIDATION_ERROR', `Password must be ${minimumLength} to 128 characters`, {
      password: `Password must be ${minimumLength} to 128 characters`,
    });
  }
}

export async function assertPasswordNotPwned(password) {
  const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const prefix = digest.slice(0, 5);
  const suffix = digest.slice(5);
  let response;
  let body;
  try {
    response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'ShoeStore-Password-Check',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Password range lookup returned ${response.status}`);
    body = await response.text();
  } catch (error) {
    logger.error('Have I Been Pwned password lookup failed.', error);
    throw new ApiError(503, 'INTERNAL', 'Password safety check is unavailable; try again later');
  }

  const entries = body.split(/\r?\n/).filter(Boolean);
  if (!entries.length || entries.some((entry) => !/^[0-9A-F]{35}:\d+$/i.test(entry.trim()))) {
    logger.error('Have I Been Pwned password lookup returned an invalid response.');
    throw new ApiError(503, 'INTERNAL', 'Password safety check is unavailable; try again later');
  }
  const isPwned = entries.some((entry) => {
    const [rangeSuffix, count] = entry.trim().split(':');
    return rangeSuffix?.toUpperCase() === suffix && Number(count) > 0;
  });
  if (isPwned) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a password that has not appeared in known data breaches', {
      password: 'Choose a password that has not appeared in known data breaches',
    });
  }
}

export async function hashPassword(password, role = 'customer') {
  assertPasswordLength(password, role);
  const digest = createHash('sha256').update(password, 'utf8').digest('hex');
  return `${passwordHashPrefix}${await bcrypt.hash(digest, 12)}`;
}

export async function verifyPassword(password, storedHash) {
  const hash = storedHash || await dummyPasswordHash;
  const usesPrehash = hash.startsWith(passwordHashPrefix);
  const candidate = usesPrehash
    ? createHash('sha256').update(password, 'utf8').digest('hex')
    : password;
  const bcryptHash = usesPrehash ? hash.slice(passwordHashPrefix.length) : hash;
  const matches = await bcrypt.compare(candidate, bcryptHash);
  return Boolean(storedHash) && matches;
}

export function needsPasswordRehash(storedHash) {
  return !storedHash?.startsWith(passwordHashPrefix);
}
