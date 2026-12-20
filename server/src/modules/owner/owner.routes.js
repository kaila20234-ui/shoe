import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import asyncHandler from '../../utils/asyncHandler.js';
import * as controller from './owner.controller.js';
import {
  transactionQuerySchema, transactionExportSchema, reportQuerySchema,
  topProductsQuerySchema, auditQuerySchema, clearStaffLockoutParamsSchema,
} from './owner.schemas.js';
import { objectIdParamsSchema } from '../../utils/validationSchemas.js';

const ownerRouter = Router();
ownerRouter.get('/transactions/export', validate({ query: transactionExportSchema }), asyncHandler(controller.exportCsv));
ownerRouter.get('/transactions/:id', validate({ params: objectIdParamsSchema }), asyncHandler(controller.detail));
ownerRouter.get('/transactions', validate({ query: transactionQuerySchema }), asyncHandler(controller.listTransactions));
ownerRouter.get('/reports/summary', validate({ query: reportQuerySchema }), asyncHandler(controller.summary));
ownerRouter.get('/reports/top-products', validate({ query: topProductsQuerySchema }), asyncHandler(controller.products));

export const auditLogsRouter = Router();
auditLogsRouter.get('/', validate({ query: auditQuerySchema }), asyncHandler(controller.auditLogs));

export const staffRecoveryRouter = Router();
staffRecoveryRouter.post(
  '/:id/clear-lockout',
  validate({ params: clearStaffLockoutParamsSchema }),
  asyncHandler(controller.clearStaffLockout),
);

export default ownerRouter;
