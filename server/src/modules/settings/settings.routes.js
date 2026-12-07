import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import * as controller from './settings.controller.js';

const router = Router();

router.get('/public', asyncHandler(controller.getPublicSettings));

export default router;
