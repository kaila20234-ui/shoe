import { ok } from '../../utils/respond.js';
import { verifyForCustomer, verifyForGuest } from './payments.service.js';
import { getGuestOrderCookie, setGuestOrderCookie } from './guestOrderCookie.js';

export async function verify(req, res) {
  return ok(res, await verifyForCustomer(req.user.id, req.params.reference));
}

export async function verifyGuest(req, res) {
  const cookieToken = getGuestOrderCookie(req, req.params.reference);
  const legacyToken = cookieToken ? '' : req.body?.token;
  const order = await verifyForGuest(req.params.reference, cookieToken || legacyToken);
  if (legacyToken) setGuestOrderCookie(res, req.params.reference, legacyToken);
  return ok(res, order);
}
