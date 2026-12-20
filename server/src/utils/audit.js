import { AuditLog } from '../models/index.js';
import { logger } from './logger.js';

export async function logAudit(req, { action, entity, entityId, meta, actor = req.user }) {
  try {
    if (!actor) return;
    await AuditLog.create({
      actorId: String(actor.id),
      actorName: actor.name,
      actorRole: actor.role,
      action,
      entity,
      entityId: String(entityId),
      ...(meta !== undefined ? { meta } : {}),
    });
  } catch (error) {
    logger.error('Unable to write audit log.', error);
  }
}
