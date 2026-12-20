import { createHash } from 'node:crypto';

const guestOrderCookieMaxAge = 24 * 60 * 60 * 1000;

function guestOrderCookieName(reference) {
  const referenceHash = createHash('sha256').update(reference).digest('hex');
  return `shoestore_guest_order_${referenceHash}`;
}

function guestOrderCookieOptions(reference) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/payments/guest-verify/${encodeURIComponent(reference)}`,
    maxAge: guestOrderCookieMaxAge,
  };
}

export function setGuestOrderCookie(res, reference, token) {
  res.cookie(guestOrderCookieName(reference), token, guestOrderCookieOptions(reference));
}

export function getGuestOrderCookie(req, reference) {
  const cookieName = guestOrderCookieName(reference);
  const entry = (req.get('cookie') || '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  return entry ? entry.slice(cookieName.length + 1) : '';
}
