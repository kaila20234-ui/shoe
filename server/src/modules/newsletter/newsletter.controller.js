import { ok } from '../../utils/respond.js';
import * as service from './newsletter.service.js';

export async function subscribe(req, res) {
  await service.subscribe(req.body.email);
  return ok(res, {});
}

export async function listSubscribers(req, res) {
  const result = await service.listSubscribers(req.query);
  return ok(res, result.items, { meta: result.meta });
}
