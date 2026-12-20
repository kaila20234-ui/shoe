import { Router } from 'express';
import { authenticate, authorize } from './middleware/auth.js';
import { readOnlyResource } from './middleware/ownerReadOnly.js';
import { MaintenanceSetting } from './models/index.js';
import { ok } from './utils/respond.js';
import asyncHandler from './utils/asyncHandler.js';
import adminUsersRouter from './modules/users/admin-users.routes.js';
import adminRouter from './modules/admin/admin.routes.js';
import authRouter from './modules/auth/auth.routes.js';
import cartRouter from './modules/cart/cart.routes.js';
import checkoutRouter from './modules/checkout/checkout.routes.js';
import complaintsRouter from './modules/complaints/complaints.routes.js';
import deliveryRouter from './modules/delivery/delivery.routes.js';
import discountsRouter from './modules/discounts/discounts.routes.js';
import newsletterRouter from './modules/newsletter/newsletter.routes.js';
import ordersRouter from './modules/orders/orders.routes.js';
import ownerRouter, { auditLogsRouter, staffRecoveryRouter } from './modules/owner/owner.routes.js';
import paymentsRouter from './modules/payments/payments.routes.js';
import productsRouter from './modules/products/products.routes.js';
import returnsRouter from './modules/returns/returns.routes.js';
import reviewsRouter from './modules/reviews/reviews.routes.js';
import usersRouter from './modules/users/users.routes.js';
import wishlistRouter from './modules/wishlist/wishlist.routes.js';
import settingsRouter from './modules/settings/settings.routes.js';

const router = Router();
router.get('/health', (_req, res) => res.json({ status: 'ok' }));
router.get('/maintenance/status', asyncHandler(async (_req, res) => {
  const setting = await MaintenanceSetting.findById('store');
  return ok(res, { enabled: Boolean(setting?.enabled) });
}));
router.use('/settings', settingsRouter);
router.use('/auth', authRouter);
router.use('/users', usersRouter);
router.use('/products', reviewsRouter);
router.use('/products', productsRouter);
router.use('/cart', cartRouter);
router.use('/wishlist', wishlistRouter);
router.use('/delivery-zones', deliveryRouter);
router.use('/discounts', discountsRouter);
router.use('/newsletter', newsletterRouter);
router.use('/checkout', checkoutRouter);
router.use('/complaints', complaintsRouter);
router.use('/orders', ordersRouter);
router.use('/payments', paymentsRouter);
router.use('/returns', returnsRouter);
export const protectedRouteGroups = [
  { prefix: '/admin', router: adminUsersRouter, roles: ['admin'] },
  { prefix: '/admin', router: adminRouter, roles: ['admin'] },
  { prefix: '/owner/staff', router: staffRecoveryRouter, roles: ['owner'] },
  { prefix: '/owner', router: ownerRouter, roles: ['owner', 'admin'], middleware: [readOnlyResource] },
  { prefix: '/audit-logs', router: auditLogsRouter, roles: ['owner', 'admin'], middleware: [readOnlyResource] },
];

for (const { prefix, router: protectedRouter, roles, middleware = [] } of protectedRouteGroups) {
  router.use(prefix, authenticate, authorize(...roles), ...middleware, protectedRouter);
}

export default router;
