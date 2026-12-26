import { Router } from 'express';
import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';
import { createImageUpload } from '../../utils/imageUpload.js';
import { uploadGlb, validateGlbFile } from '../../utils/modelUpload.js';
import { validate } from '../../middleware/validate.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { logAudit } from '../../utils/audit.js';
import { ok } from '../../utils/respond.js';
import {
  createCloudinaryUploadSignature,
  verifyCloudinaryImage,
  verifyCloudinaryModel,
} from '../../utils/cloudinaryUpload.js';
import * as controller from './admin.controller.js';
import {
  adminProductCreateSchema, adminProductPatchSchema, adminZoneSchema, adminDiscountSchema,
  adminDiscountPatchSchema, adminOrderStatusSchema, adminReviewSchema, adminReturnSchema, adminOrderListSchema,
  maintenanceModeSchema, stockSchema, lowStockQuerySchema, reviewQuerySchema, returnQuerySchema,
  adminProductListSchema, adminObjectIdParamsSchema,
} from './admin.schemas.js';
import { newsletterSubscriberQuerySchema } from '../newsletter/newsletter.schemas.js';
import * as complaintController from '../complaints/complaints.controller.js';
import * as newsletterController from '../newsletter/newsletter.controller.js';
import * as settingsController from '../settings/settings.controller.js';
import { storeSettingsPatchSchema } from '../settings/settings.schemas.js';
import {
  adminComplaintMessageSchema,
  complaintReferenceSchema,
  listComplaintsQuerySchema,
  updateComplaintStatusSchema,
} from '../complaints/complaints.schemas.js';

const imageUpload = createImageUpload('products');
const cloudinaryProductImageSchema = {
  body: z.object({
    publicId: z.string().regex(/^shoe-store\/products\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i),
  }),
};
const cloudinaryModelSchema = {
  body: z.object({
    publicId: z.string().regex(/^shoe-store\/models\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.glb$/i),
  }),
};

const router = Router();
router.get('/dashboard/summary', asyncHandler(controller.dashboard));
router.get('/settings', asyncHandler(settingsController.getAdminSettings));
router.patch('/settings', validate({ body: storeSettingsPatchSchema }), asyncHandler(settingsController.updateAdminSettings));
router.get('/settings/maintenance', asyncHandler(controller.getMaintenanceMode));
router.patch('/settings/maintenance', validate({ body: maintenanceModeSchema }), asyncHandler(controller.setMaintenanceMode));
router.get('/products', validate({ query: adminProductListSchema }), asyncHandler(controller.listProducts));
router.post('/products', validate({ body: adminProductCreateSchema }), asyncHandler(controller.createProduct));
router.patch('/products/:id', validate({ params: adminObjectIdParamsSchema, body: adminProductPatchSchema }), asyncHandler(controller.updateProduct));
router.delete('/products/:id', validate({ params: adminObjectIdParamsSchema }), asyncHandler(controller.deleteProduct));
router.patch('/products/:id/stock', validate({ params: adminObjectIdParamsSchema, body: stockSchema }), asyncHandler(controller.updateStock));
router.get('/inventory/low-stock', validate({ query: lowStockQuerySchema }), asyncHandler(controller.lowStock));
router.post('/uploads/image', imageUpload.single('image'), (req, _res, next) => {
  if (!req.file) return next(new ApiError(400, 'VALIDATION_ERROR', 'Image file is required'));
  return next();
}, asyncHandler(controller.uploadImage));
router.post('/uploads/image/sign', asyncHandler(async (_req, res) => (
  ok(res, createCloudinaryUploadSignature('image'))
)));
router.post('/uploads/image/complete', validate(cloudinaryProductImageSchema), asyncHandler(async (req, res) => {
  const url = await verifyCloudinaryImage(req.body.publicId);
  await logAudit(req, { action: 'image.upload', entity: 'image', entityId: req.body.publicId });
  return ok(res, { url });
}));
router.post('/uploads/model', uploadGlb, asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'VALIDATION_ERROR', 'GLB model file is required');
  await validateGlbFile(req.file);
  return controller.uploadModel(req, res);
}));
router.post('/uploads/model/sign', asyncHandler(async (_req, res) => (
  ok(res, createCloudinaryUploadSignature('model'))
)));
router.post('/uploads/model/complete', validate(cloudinaryModelSchema), asyncHandler(async (req, res) => {
  const url = await verifyCloudinaryModel(req.body.publicId);
  await logAudit(req, { action: 'model.upload', entity: 'model', entityId: req.body.publicId });
  return ok(res, { url });
}));
router.get('/orders', validate({ query: adminOrderListSchema }), asyncHandler(controller.listOrders));
router.get('/orders/:id', validate({ params: adminObjectIdParamsSchema }), asyncHandler(controller.getOrder));
router.patch('/orders/:id/status', validate({ params: adminObjectIdParamsSchema, body: adminOrderStatusSchema }), asyncHandler(controller.changeOrderStatus));
router.get('/delivery-zones', asyncHandler(controller.listZones));
router.post('/delivery-zones', validate({ body: adminZoneSchema }), asyncHandler(controller.createZone));
router.patch('/delivery-zones/:id', validate({ params: adminObjectIdParamsSchema, body: adminZoneSchema.partial() }), asyncHandler(controller.updateZone));
router.delete('/delivery-zones/:id', validate({ params: adminObjectIdParamsSchema }), asyncHandler(controller.deleteZone));
router.get('/discounts', asyncHandler(controller.listDiscounts));
router.post('/discounts', validate({ body: adminDiscountSchema }), asyncHandler(controller.createDiscount));
router.patch('/discounts/:id', validate({ params: adminObjectIdParamsSchema, body: adminDiscountPatchSchema }), asyncHandler(controller.updateDiscount));
router.delete('/discounts/:id', validate({ params: adminObjectIdParamsSchema }), asyncHandler(controller.deleteDiscount));
router.get('/reviews', validate({ query: reviewQuerySchema }), asyncHandler(controller.listReviews));
router.patch('/reviews/:id', validate({ params: adminObjectIdParamsSchema, body: adminReviewSchema }), asyncHandler(controller.moderateReview));
router.get('/returns', validate({ query: returnQuerySchema }), asyncHandler(controller.listReturns));
router.patch('/returns/:id', validate({ params: adminObjectIdParamsSchema, body: adminReturnSchema }), asyncHandler(controller.updateReturn));
router.get('/newsletter/subscribers', validate({ query: newsletterSubscriberQuerySchema }), asyncHandler(newsletterController.listSubscribers));
router.get('/complaints', validate({ query: listComplaintsQuerySchema }), asyncHandler(complaintController.listAdmin));
router.get('/complaints/:reference', validate({ params: complaintReferenceSchema }), asyncHandler(complaintController.getAdmin));
router.patch(
  '/complaints/:reference/status',
  validate({ params: complaintReferenceSchema, body: updateComplaintStatusSchema }),
  asyncHandler(complaintController.updateStatus),
);
router.post(
  '/complaints/:reference/messages',
  validate({ params: complaintReferenceSchema, body: adminComplaintMessageSchema }),
  asyncHandler(complaintController.replyAdmin),
);

export default router;
