import { MaintenanceSetting } from '../models/index.js';
import ApiError from '../utils/ApiError.js';

const availableDuringMaintenance = new Set([
  '/health',
  '/maintenance/status',
  '/auth/admin/login',
  '/auth/me',
  '/payments/paystack/webhook',
]);

export async function enforceMaintenanceMode(req, _res, next) {
  const isAdminRoute = req.path === '/admin' || req.path.startsWith('/admin/')
    || req.path === '/audit-logs' || req.path.startsWith('/audit-logs/');
  if (isAdminRoute || availableDuringMaintenance.has(req.path)) return next();

  const setting = await MaintenanceSetting.findById('store');
  if (setting?.enabled) {
    return next(new ApiError(503, 'MAINTENANCE_MODE', 'The store is temporarily unavailable for maintenance.'));
  }
  return next();
}
