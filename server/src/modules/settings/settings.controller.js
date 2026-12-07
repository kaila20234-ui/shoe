import { logAudit } from '../../utils/audit.js';
import { ok } from '../../utils/respond.js';
import * as service from './settings.service.js';

export async function getPublicSettings(_req, res) {
  return ok(res, await service.getPublicSettings());
}

export async function getAdminSettings(_req, res) {
  return ok(res, await service.getAdminSettings());
}

export async function updateAdminSettings(req, res) {
  const settings = await service.updateAdminSettings(req.body);
  await logAudit(req, {
    action: 'store.settings.update',
    entity: 'store',
    entityId: 'store',
    meta: req.body,
  });
  return ok(res, settings);
}
