import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import asyncHandler from '../../utils/asyncHandler.js';
import * as controller from './reviews.controller.js';
import { productReviewsParamsSchema, reviewInputSchema, reviewListQuerySchema } from './reviews.schemas.js';

const router = Router();
router.get('/:id/reviews', validate({ params: productReviewsParamsSchema, query: reviewListQuerySchema }), asyncHandler(controller.list));
router.post('/:id/reviews', authenticate, authorize('customer'), validate({ params: productReviewsParamsSchema, body: reviewInputSchema }), asyncHandler(controller.create));

export default router;
