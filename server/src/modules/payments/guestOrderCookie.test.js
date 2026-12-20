import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getGuestOrderCookie, setGuestOrderCookie } from './guestOrderCookie.js';
import { respondWithCheckout } from '../checkout/checkout.controller.js';

test('guest order access is sent only in a scoped HttpOnly cookie', () => {
  const cookies = [];
  const res = {
    cookie(name, value, options) {
      cookies.push({ name, value, options });
    },
    status(status) {
      this.statusCode = status;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const reference = 'SS-20261114-10203';
  const token = 'a'.repeat(64);

  const response = respondWithCheckout(res, {
    order: { orderNumber: reference },
    guestAccessToken: token,
    paystack: { reference, authorizationUrl: 'https://checkout.paystack.com/example' },
  });

  assert.equal(response, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.guestAccessToken, undefined);
  assert.equal(cookies.length, 1);
  assert.equal(cookies[0].value, token);
  assert.equal(cookies[0].options.httpOnly, true);
  assert.equal(cookies[0].options.sameSite, 'lax');
  assert.equal(cookies[0].options.path, `/api/payments/guest-verify/${reference}`);
  assert.equal(cookies[0].options.maxAge, 24 * 60 * 60 * 1000);

  const request = {
    get(header) {
      return header === 'cookie' ? `${cookies[0].name}=${token}` : undefined;
    },
  };
  assert.equal(getGuestOrderCookie(request, reference), token);
  assert.equal(getGuestOrderCookie(request, 'SS-20261114-99999'), '');
});

test('guest order cookie is Secure in production', (t) => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  });

  let cookieOptions;
  setGuestOrderCookie({
    cookie(_name, _value, options) {
      cookieOptions = options;
    },
  }, 'SS-20261114-10204', 'b'.repeat(64));

  assert.equal(cookieOptions.secure, true);
});
