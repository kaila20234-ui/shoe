import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { rejectOwnerWrites } from '../../middleware/ownerReadOnly.js';
import { failedLoginRateLimit, requestRateLimit } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import asyncHandler from '../../utils/asyncHandler.js';
import * as controller from './auth.controller.js';
import ApiError from '../../utils/ApiError.js';
import { createImageUpload } from '../../utils/imageUpload.js';
import { createCloudinaryUploadSignature, verifyCloudinaryImage } from '../../utils/cloudinaryUpload.js';
import { ok } from '../../utils/respond.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from './auth.schemas.js';
import { z } from 'zod';

const router = Router();
const avatarUpload = createImageUpload('avatars');
const registrationRateLimit = requestRateLimit({
  max: 5,
  message: 'Too many registration attempts; try again later',
});
const verificationEmailRateLimit = requestRateLimit({
  max: 3,
  message: 'Too many verification email requests; try again later',
});
const loginRateLimit = requestRateLimit({
  max: 10,
  message: 'Too many sign-in attempts; try again later',
});
const adminLoginRateLimit = requestRateLimit({
  max: 8,
  message: 'Too many staff sign-in attempts; try again later',
});
const passwordRecoveryRateLimit = requestRateLimit({
  max: 5,
  message: 'Too many password recovery attempts; try again later',
});
const failedLoginCombinationRateLimit = failedLoginRateLimit();
router.post('/register', registrationRateLimit, validate({ body: registerSchema }), asyncHandler(controller.register));
router.post('/login', loginRateLimit, validate({ body: loginSchema }), failedLoginCombinationRateLimit, asyncHandler(controller.login));
router.post('/admin/login', adminLoginRateLimit, validate({ body: loginSchema }), failedLoginCombinationRateLimit, asyncHandler(controller.staffLogin));
router.post('/refresh', asyncHandler(controller.refresh));
router.post('/admin/refresh', asyncHandler(controller.staffRefresh));
router.post('/logout', asyncHandler(controller.logout));
router.post('/admin/logout', asyncHandler(controller.staffLogout));
router.post('/verify-email', validate({ body: verifyEmailSchema }), asyncHandler(controller.verifyEmail));
router.post('/resend-verification', verificationEmailRateLimit, validate({ body: resendVerificationSchema }), asyncHandler(controller.resendVerification));
router.post('/forgot-password', passwordRecoveryRateLimit, validate({ body: forgotPasswordSchema }), asyncHandler(controller.forgotPassword));
router.post('/reset-password', passwordRecoveryRateLimit, validate({ body: resetPasswordSchema }), asyncHandler(controller.resetPassword));
router.get('/me', authenticate, asyncHandler(controller.me));
router.post('/me/avatar/sign', authenticate, asyncHandler(async (_req, res) => (
  ok(res, createCloudinaryUploadSignature('avatar'))
)));
router.post(
  '/me/avatar/complete',
  authenticate,
  validate({ body: z.object({
    publicId: z.string().regex(/^shoe-store\/avatars\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i),
  }) }),
  asyncHandler(async (req, res) => {
    req.cloudinaryAssetUrl = await verifyCloudinaryImage(req.body.publicId, 'avatars');
    return controller.uploadAvatar(req, res);
  }),
);
router.post('/me/avatar', authenticate, avatarUpload.single('image'), (req, _res, next) => {
  if (!req.file) return next(new ApiError(400, 'VALIDATION_ERROR', 'Image file is required'));
  return next();
}, asyncHandler(controller.uploadAvatar));
router.patch('/me', authenticate, rejectOwnerWrites, validate({ body: updateProfileSchema }), asyncHandler(controller.updateProfile));
router.patch('/change-password', authenticate, rejectOwnerWrites, validate({ body: changePasswordSchema }), asyncHandler(controller.changePassword));

export default router;
