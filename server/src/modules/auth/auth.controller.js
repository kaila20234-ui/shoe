import { randomBytes, createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { User } from '../../models/index.js';
import ApiError from '../../utils/ApiError.js';
import { ok } from '../../utils/respond.js';
import { logAudit } from '../../utils/audit.js';
import { logger } from '../../utils/logger.js';
import { config } from '../../config/env.js';
import { findConsumedRefreshToken, rememberConsumedRefreshToken } from '../../utils/redis.js';
import {
  createMfaSetupUrl,
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSecret,
  verifyMfaCode,
} from './mfa.js';
import * as authService from './auth.service.js';
import {
  assertPasswordLength,
  assertPasswordNotPwned,
  hashPassword,
  needsPasswordRehash,
  verifyPassword,
} from './passwords.js';

const refreshCookiePath = '/api/auth';
const loginFailureThreshold = 5;
const accountLockDurationMs = 15 * 60 * 1000;
const mfaEnrollmentDurationMs = 10 * 60 * 1000;

function publicUser(user) {
  return user.toJSON();
}

function createAccessToken(user, lifetime) {
  if (!process.env.JWT_SECRET) throw new ApiError(500, 'INTERNAL', 'JWT_SECRET is not configured');
  return jwt.sign(
    { sub: String(user.id), role: user.role, ver: user.tokenVersion ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: lifetime, algorithm: 'HS256' },
  );
}

function refreshCookieName(session) {
  return session === 'staff' ? 'shoestore_staff_refresh' : 'shoestore_customer_refresh';
}

function refreshFields(session) {
  return session === 'staff'
    ? { hash: 'staffRefreshTokenHash', expires: 'staffRefreshTokenExpiresAt' }
    : { hash: 'customerRefreshTokenHash', expires: 'customerRefreshTokenExpiresAt' };
}

function setRefreshCookie(res, session, value, maxAge) {
  res.cookie(refreshCookieName(session), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: refreshCookiePath,
    maxAge,
  });
}

function clearRefreshCookie(res, session) {
  res.clearCookie(refreshCookieName(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: refreshCookiePath,
  });
}

function cookieValue(req, name) {
  const entry = (req.get('cookie') || '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : '';
}

function requireClientOrigin(req) {
  const expectedOrigin = new URL(config.clientUrl).origin;
  const supplied = [req.get('origin'), req.get('referer')].filter(Boolean);
  if (!supplied.length || supplied.some((value) => {
    try {
      return new URL(value).origin !== expectedOrigin;
    } catch {
      return true;
    }
  })) {
    throw new ApiError(403, 'FORBIDDEN', 'Request origin is not allowed');
  }
}

async function establishSession(user, res, session = user.role === 'customer' ? 'customer' : 'staff') {
  const fields = refreshFields(session);
  const lifetimeMs = session === 'staff' ? 8 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const refreshToken = randomBytes(32).toString('base64url');
  user[fields.hash] = createHash('sha256').update(refreshToken).digest('hex');
  user[fields.expires] = new Date(Date.now() + lifetimeMs);
  user.loginFailureCount = 0;
  user.loginLockedUntil = undefined;
  await user.save();
  setRefreshCookie(res, session, refreshToken, lifetimeMs);
  return {
    token: createAccessToken(user, session === 'staff' ? '5m' : '15m'),
    user: publicUser(user),
  };
}

async function recordLoginFailure(user) {
  if (!user) return false;
  const now = new Date();
  const nextCount = {
    $add: [
      {
        $cond: [
          {
            $and: [
              { $ne: [{ $ifNull: ['$loginLockedUntil', null] }, null] },
              { $lte: ['$loginLockedUntil', now] },
            ],
          },
          0,
          { $ifNull: ['$loginFailureCount', 0] },
        ],
      },
      1,
    ],
  };
  const updatedUser = await User.findByIdAndUpdate(user._id, [{
    $set: {
      loginFailureCount: nextCount,
      loginLockedUntil: {
        $cond: [
          { $gte: [nextCount, loginFailureThreshold] },
          new Date(now.getTime() + accountLockDurationMs),
          '$$REMOVE',
        ],
      },
    },
  }], { new: true });
  if (!updatedUser) return false;
  user.loginFailureCount = updatedUser.loginFailureCount;
  user.loginLockedUntil = updatedUser.loginLockedUntil;
  return Boolean(user.loginLockedUntil && user.loginLockedUntil.getTime() > now.getTime());
}

async function auditStaffEvent(req, user, action, meta) {
  await logAudit(req, {
    actor: user,
    action,
    entity: 'user',
    entityId: String(user.id),
    ...(meta ? { meta } : {}),
  });
}

async function auditFailedStaffLogin(req, user, reason, lockedOut = false) {
  await auditStaffEvent(req, user, 'staff.login.failed', { reason });
  if (lockedOut) await auditStaffEvent(req, user, 'staff.login.lockout', { reason });
}

async function findUserForLogin({ email, password }, onStaffFailure) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (user?.loginLockedUntil && user.loginLockedUntil.getTime() > Date.now()) {
    await verifyPassword(password, null);
    if (user.role === 'admin' || user.role === 'owner') await onStaffFailure?.(user, 'locked');
    throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
  }
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!user || !passwordMatches) {
    const wasLocked = Boolean(user?.loginLockedUntil && user.loginLockedUntil.getTime() > Date.now());
    const lockedOut = await recordLoginFailure(user);
    if ((user?.role === 'admin' || user?.role === 'owner') && onStaffFailure) {
      await onStaffFailure(user, 'invalid_credentials', lockedOut && !wasLocked);
    }
    throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
  }
  if (!user.isActive) {
    if ((user.role === 'admin' || user.role === 'owner') && onStaffFailure) await onStaffFailure(user, 'inactive');
    throw new ApiError(403, 'FORBIDDEN', 'This account is blocked');
  }
  if (user.emailVerified === false) {
    if ((user.role === 'admin' || user.role === 'owner') && onStaffFailure) await onStaffFailure(user, 'unverified');
    throw new ApiError(403, 'FORBIDDEN', 'Verify your email before signing in');
  }
  return user;
}

async function upgradeLegacyPasswordHash(user, password) {
  const minimumLength = user.role === 'admin' || user.role === 'owner' ? 12 : 8;
  if (needsPasswordRehash(user.passwordHash)
    && password.length >= minimumLength
    && password.length <= 128) {
    user.passwordHash = await hashPassword(password, user.role);
    await user.save();
  }
}

export async function register(req, res) {
  const result = await authService.register(req.body);
  return ok(res, result, {
    status: 201,
    message: 'If verification is needed, check your email for a link',
  });
}

export async function verifyEmail(req, res) {
  await authService.verifyEmail(req.body.token);
  return ok(res, {}, { message: 'Email verified. You can now sign in.' });
}

export async function resendVerification(req, res) {
  await authService.resendVerification(req.body.email);
  return ok(res, {}, { message: 'If that email has an unverified account, a verification link has been sent.' });
}

export async function login(req, res) {
  const user = await findUserForLogin(req.body);
  if (user.role !== 'customer') {
    throw new ApiError(403, 'FORBIDDEN', 'This account must use the staff sign-in');
  }
  await upgradeLegacyPasswordHash(user, req.body.password);
  return ok(res, await establishSession(user, res, 'customer'));
}

export async function staffLogin(req, res) {
  const user = await findUserForLogin(req.body, (staff, reason, lockedOut) => (
    auditFailedStaffLogin(req, staff, reason, lockedOut)
  ));
  if (user.role !== 'admin' && user.role !== 'owner') {
    throw new ApiError(403, 'FORBIDDEN', 'This account does not have staff access');
  }
  await upgradeLegacyPasswordHash(user, req.body.password);
  let enrolledNow = false;
  if (user.staffMfaEnabled) {
    if (!req.body.mfaCode) return ok(res, { mfaRequired: true });
    const secret = decryptMfaSecret(user.staffMfaSecretEncrypted);
    if (!verifyMfaCode(secret, req.body.mfaCode)) {
      const wasLocked = Boolean(user.loginLockedUntil && user.loginLockedUntil.getTime() > Date.now());
      const lockedOut = await recordLoginFailure(user);
      await auditFailedStaffLogin(req, user, 'invalid_mfa', lockedOut && !wasLocked);
      throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
    }
  } else {
    if (!user.staffMfaPendingSecretEncrypted
      || !user.staffMfaPendingExpiresAt
      || user.staffMfaPendingExpiresAt.getTime() <= Date.now()) {
      const secret = generateMfaSecret();
      user.staffMfaPendingSecretEncrypted = encryptMfaSecret(secret);
      user.staffMfaPendingExpiresAt = new Date(Date.now() + mfaEnrollmentDurationMs);
      await user.save();
      await auditStaffEvent(req, user, 'staff.mfa.enrollment_started');
      return ok(res, {
        mfaSetupRequired: true,
        otpauthUrl: createMfaSetupUrl(user.email, secret),
      });
    }
    if (!req.body.mfaCode) {
      return ok(res, {
        mfaSetupRequired: true,
        otpauthUrl: createMfaSetupUrl(user.email, decryptMfaSecret(user.staffMfaPendingSecretEncrypted)),
      });
    }
    if (!verifyMfaCode(decryptMfaSecret(user.staffMfaPendingSecretEncrypted), req.body.mfaCode)) {
      const wasLocked = Boolean(user.loginLockedUntil && user.loginLockedUntil.getTime() > Date.now());
      const lockedOut = await recordLoginFailure(user);
      await auditFailedStaffLogin(req, user, 'invalid_mfa', lockedOut && !wasLocked);
      throw new ApiError(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
    }
    user.staffMfaSecretEncrypted = user.staffMfaPendingSecretEncrypted;
    user.staffMfaPendingSecretEncrypted = undefined;
    user.staffMfaPendingExpiresAt = undefined;
    user.staffMfaEnabled = true;
    enrolledNow = true;
  }
  const session = await establishSession(user, res, 'staff');
  if (enrolledNow) await auditStaffEvent(req, user, 'staff.mfa.enrolled');
  await auditStaffEvent(req, user, 'staff.login.success');
  return ok(res, session);
}

const redisRefreshTokenStore = {
  remember: rememberConsumedRefreshToken,
  find: findConsumedRefreshToken,
};

export async function refreshSession(req, res, session, tokenStore = redisRefreshTokenStore) {
  requireClientOrigin(req);
  const fields = refreshFields(session);
  const token = cookieValue(req, refreshCookieName(session));
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Refresh session is required');
  const oldHash = createHash('sha256').update(token).digest('hex');
  const now = new Date();
  const roleFilter = session === 'staff' ? { $in: ['admin', 'owner'] } : 'customer';
  const user = await User.findOne({
    [fields.hash]: oldHash,
    [fields.expires]: { $gt: new Date() },
    role: roleFilter,
  });
  if (!user || !user.isActive) {
    const consumed = await tokenStore.find(oldHash);
    if (consumed?.session === session && consumed.userId) {
      await User.findOneAndUpdate(
        { _id: consumed.userId, role: roleFilter },
        {
          $inc: { tokenVersion: 1 },
          $unset: {
            [fields.hash]: 1,
            [fields.expires]: 1,
          },
        },
        { new: true },
      );
    }
    clearRefreshCookie(res, session);
    throw new ApiError(401, 'UNAUTHENTICATED', 'Refresh session is invalid or expired');
  }

  const lifetimeMs = session === 'staff' ? 8 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const refreshToken = randomBytes(32).toString('base64url');
  const nextExpiry = new Date(now.getTime() + lifetimeMs);
  await tokenStore.remember(oldHash, {
    userId: String(user.id),
    session,
  }, Math.max(1, user[fields.expires].getTime() - now.getTime()));
  const rotatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      [fields.hash]: oldHash,
      [fields.expires]: { $gt: now },
      role: roleFilter,
      isActive: true,
    },
    {
      $set: {
        [fields.hash]: createHash('sha256').update(refreshToken).digest('hex'),
        [fields.expires]: nextExpiry,
      },
    },
    { new: true },
  );
  if (!rotatedUser) {
    const consumed = await tokenStore.find(oldHash);
    if (consumed?.session === session && consumed.userId) {
      await User.findOneAndUpdate(
        { _id: consumed.userId, role: roleFilter },
        {
          $inc: { tokenVersion: 1 },
          $unset: {
            [fields.hash]: 1,
            [fields.expires]: 1,
          },
        },
        { new: true },
      );
    }
    clearRefreshCookie(res, session);
    throw new ApiError(401, 'UNAUTHENTICATED', 'Refresh session is invalid or expired');
  }
  setRefreshCookie(res, session, refreshToken, lifetimeMs);
  return ok(res, {
    token: createAccessToken(rotatedUser, session === 'staff' ? '5m' : '15m'),
    user: publicUser(rotatedUser),
  });
}

export async function refresh(req, res) {
  return refreshSession(req, res, 'customer');
}

export async function staffRefresh(req, res) {
  return refreshSession(req, res, 'staff');
}

async function revokeSession(req, res, session) {
  requireClientOrigin(req);
  const fields = refreshFields(session);
  const token = cookieValue(req, refreshCookieName(session));
  if (token) {
    const user = await User.findOne({
      [fields.hash]: createHash('sha256').update(token).digest('hex'),
    });
    if (user) {
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      user[fields.hash] = undefined;
      user[fields.expires] = undefined;
      await user.save();
    }
  }
  clearRefreshCookie(res, session);
  return ok(res, {});
}

export async function logout(req, res) {
  return revokeSession(req, res, 'customer');
}

export async function staffLogout(req, res) {
  return revokeSession(req, res, 'staff');
}

export async function forgotPassword(req, res) {
  setImmediate(() => {
    authService.forgotPassword(req.body.email)
      .catch((error) => logger.error('Password recovery could not be completed.', error));
  });
  return ok(res, {});
}

export async function resetPassword(req, res) {
  const tokenHash = createHash('sha256').update(req.body.token).digest('hex');
  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  });
  if (!user) throw new ApiError(400, 'VALIDATION_ERROR', 'Password reset token is invalid or expired');
  assertPasswordLength(req.body.password, user.role);
  await assertPasswordNotPwned(req.body.password);
  user.passwordHash = await hashPassword(req.body.password, user.role);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.customerRefreshTokenHash = undefined;
  user.customerRefreshTokenExpiresAt = undefined;
  user.staffRefreshTokenHash = undefined;
  user.staffRefreshTokenExpiresAt = undefined;
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpiresAt = undefined;
  await user.save();
  await logAudit(req, {
    actor: user,
    action: 'auth.password.reset',
    entity: 'user',
    entityId: user.id,
  });
  return ok(res, {});
}

export async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  return ok(res, publicUser(user));
}

export async function updateProfile(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  if (req.body.name !== undefined) user.name = req.body.name;
  if (req.body.phone !== undefined) user.phone = req.body.phone || undefined;
  await user.save();
  return ok(res, publicUser(user));
}

export async function uploadAvatar(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  user.avatarUrl = req.cloudinaryAssetUrl || `/uploads/avatars/${req.file.filename}`;
  await user.save();
  await logAudit(req, { action: 'profile.avatar_update', entity: 'user', entityId: user.id });
  return ok(res, publicUser(user));
}

export async function changePassword(req, res) {
  const user = await User.findById(req.user.id);
  if (!user || !await verifyPassword(req.body.currentPassword, user.passwordHash)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Current password is incorrect');
  }
  assertPasswordLength(req.body.newPassword, user.role);
  await assertPasswordNotPwned(req.body.newPassword);
  user.passwordHash = await hashPassword(req.body.newPassword, user.role);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.customerRefreshTokenHash = undefined;
  user.customerRefreshTokenExpiresAt = undefined;
  user.staffRefreshTokenHash = undefined;
  user.staffRefreshTokenExpiresAt = undefined;
  await user.save();
  await logAudit(req, {
    actor: user,
    action: 'auth.password.change',
    entity: 'user',
    entityId: user.id,
  });
  return ok(res, {});
}
