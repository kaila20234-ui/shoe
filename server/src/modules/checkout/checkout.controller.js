import { ok } from '../../utils/respond.js';
import ApiError from '../../utils/ApiError.js';
import { createCheckout } from './checkout.service.js';
import { setGuestOrderCookie } from '../payments/guestOrderCookie.js';

export function respondWithCheckout(res, result) {
  const { guestAccessToken, ...clientResult } = result;
  if (guestAccessToken && result.paystack) {
    setGuestOrderCookie(res, result.paystack.reference, guestAccessToken);
  }
  return ok(res, clientResult, { status: 201 });
}

export async function create(req, res) {
  if (req.user && req.user.role !== 'customer') {
    throw new ApiError(403, 'FORBIDDEN', 'Only customers can use a signed-in checkout');
  }
  return respondWithCheckout(res, await createCheckout(req.user?.id, req.body));
}
