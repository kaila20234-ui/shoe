import { createHash, randomBytes } from 'node:crypto';
import { StoreSettings, User } from '../../models/index.js';
import { config } from '../../config/env.js';
import ApiError from '../../utils/ApiError.js';
import { sendMail } from '../../utils/mailer.js';
import { registerSchema } from './auth.schemas.js';
import {
  assertPasswordLength,
  assertPasswordNotPwned,
  hashPassword,
  verifyPassword,
} from './passwords.js';

const emailVerificationLifetimeMs = 24 * 60 * 60 * 1000;
const emailVerificationResendCooldownMs = 60 * 1000;

function emailVerificationMessage(email, token) {
  const verificationUrl = `${config.clientUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
  return sendMail({
    to: email,
    subject: 'Verify your Shoe Store email',
    html: `<p>Confirm your email address to activate your account.</p><p><a href="${verificationUrl}">Verify email</a></p><p>This link expires in 24 hours.</p>`,
    preview: verificationUrl,
  });
}

export async function register(input) {
  const { name, email, password, phone } = registerSchema.parse(input);
  const storeSettings = await StoreSettings.findById('store');
  if (storeSettings?.customerRegistrationEnabled === false) {
    throw new ApiError(403, 'FORBIDDEN', 'Customer registration is currently unavailable');
  }
  await assertPasswordNotPwned(password);
  if (await User.exists({ email })) {
    await resendVerification(email);
    return { email };
  }

  const passwordHash = await hashPassword(password);
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  let user;
  try {
    user = await User.create({
      name,
      email,
      passwordHash,
      phone,
      role: 'customer',
      isActive: true,
      emailVerified: false,
      emailVerificationTokenHash: createHash('sha256').update(token).digest('hex'),
      emailVerificationExpiresAt: new Date(now.getTime() + emailVerificationLifetimeMs),
      emailVerificationLastSentAt: now,
    });
  } catch (error) {
    if (error?.code !== 11000 || !error.keyPattern?.email) throw error;
    await resendVerification(email);
    return { email };
  }
  await emailVerificationMessage(user.email, token);
  return { email: user.email };
}

export async function verifyEmail(token) {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: { $gt: new Date() },
  });
  if (!user) throw new ApiError(400, 'VALIDATION_ERROR', 'Verification link is invalid or expired');
  if (!user.emailVerified) {
    user.emailVerified = true;
    await user.save();
  }
}

export async function resendVerification(email) {
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  const resendBefore = new Date(now.getTime() - emailVerificationResendCooldownMs);
  const user = await User.findOneAndUpdate({
    email,
    emailVerified: false,
    $or: [
      { emailVerificationLastSentAt: { $exists: false } },
      { emailVerificationLastSentAt: { $lte: resendBefore } },
    ],
  }, {
    $set: {
      emailVerificationTokenHash: createHash('sha256').update(token).digest('hex'),
      emailVerificationExpiresAt: new Date(now.getTime() + emailVerificationLifetimeMs),
      emailVerificationLastSentAt: now,
    },
  }, { new: true });
  if (!user) {
    console.info('Verification email skipped: no eligible unverified customer or resend cooldown is active');
    return;
  }
  await emailVerificationMessage(user.email, token);
}

export async function forgotPassword(email) {
  const user = await User.findOne({ email });
  if (!user) return;

  const token = randomBytes(32).toString('hex');
  user.resetPasswordTokenHash = createHash('sha256').update(token).digest('hex');
  user.resetPasswordExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();

  const resetUrl = `${config.clientUrl}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: user.email,
    subject: 'Reset your Shoe Store password',
    html: `<p>Use this link to reset your password. It expires in one hour.</p><p><a href="${resetUrl}">Reset password</a></p>`,
  });
}

export async function resetPassword({ token, password }) {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  }).select('+resetPasswordTokenHash +resetPasswordExpiresAt');
  if (!user) throw new ApiError(400, 'VALIDATION_ERROR', 'Reset token is invalid or expired');

  assertPasswordLength(password, user.role);
  await assertPasswordNotPwned(password);
  user.passwordHash = await hashPassword(password, user.role);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.customerRefreshTokenHash = undefined;
  user.customerRefreshTokenExpiresAt = undefined;
  user.staffRefreshTokenHash = undefined;
  user.staffRefreshTokenExpiresAt = undefined;
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpiresAt = undefined;
  await user.save();
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Current password is incorrect', {
      currentPassword: 'Current password is incorrect',
    });
  }
  assertPasswordLength(newPassword, user.role);
  await assertPasswordNotPwned(newPassword);
  user.passwordHash = await hashPassword(newPassword, user.role);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.customerRefreshTokenHash = undefined;
  user.customerRefreshTokenExpiresAt = undefined;
  user.staffRefreshTokenHash = undefined;
  user.staffRefreshTokenExpiresAt = undefined;
  await user.save();
}
