import { Router } from 'express';
import { requestRateLimit } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import asyncHandler from '../../utils/asyncHandler.js';
import * as controller from './newsletter.controller.js';
import { newsletterSubscribeSchema } from './newsletter.schemas.js';

const router = Router();
const subscribeRateLimit = requestRateLimit({
  max: 5,
  message: 'Too many subscription attempts; try again later',
});

router.post('/subscribe', subscribeRateLimit, validate({ body: newsletterSubscribeSchema }), asyncHandler(controller.subscribe));

export default router;
