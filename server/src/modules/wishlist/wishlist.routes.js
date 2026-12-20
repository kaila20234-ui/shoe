import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import asyncHandler from '../../utils/asyncHandler.js';
import * as controller from './wishlist.controller.js';
import { productIdSchema } from './wishlist.schemas.js';

const router = Router();
router.use(authenticate, authorize('customer'));
router.get('/', asyncHandler(controller.list));
router.post('/:productId', validate({ params: productIdSchema }), asyncHandler(controller.add));
router.delete('/:productId', validate({ params: productIdSchema }), asyncHandler(controller.remove));

export default router;
