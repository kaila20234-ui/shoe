# Shoe Store API

## Run locally

Use Node.js 20.19+, MongoDB, and Redis. From `server/`, copy `.env.example` to `.env`, set `MONGODB_URI`, a randomly generated `JWT_SECRET` of at least 32 bytes, and a random `MFA_ENCRYPTION_KEY` of at least 32 bytes, then run:

```sh
npm install
npm run dev
```

The API listens on port 5000 by default. `GET /api/health` is available for a health check. `npm start` starts the production server.

Rate limits use Redis and fail closed when Redis is unavailable. Login attempts are limited by IP and normalized email, and five failed account attempts trigger a 15-minute lockout. Set `REDIS_URL` for the deployment. Set `TRUST_PROXY` explicitly to the appropriate Express proxy-hop count or trusted proxy CIDR. Customer access JWTs expire after 15 minutes and refresh sessions after 7 days; staff access JWTs expire after 5 minutes and refresh sessions after 8 hours. Access tokens are held in client memory and refresh tokens are rotated in HttpOnly cookies. Admin and owner accounts must enroll an authenticator app with TOTP at first sign-in.

An owner can clear a staff account lockout with `POST /api/owner/staff/:id/clear-lockout`. For break-glass recovery from a secured operations environment, run `node src/scripts/clear-staff-lockout.js <owner-user-id> <staff-user-id>` from `server/`; the script verifies the actor and target are staff accounts and writes an audit record.

There is no automated MFA reset endpoint. Lockout recovery does not reset MFA; establish an audited operator recovery procedure before production deployment.

New passwords are checked against Have I Been Pwned using its five-character SHA-1 range API (the password and full hash are never sent). Set `MODEL_URL_ALLOWED_HOSTS` to a comma-separated allowlist of CDN hostnames. In local development, leave it empty to allow uploaded `/uploads/models/<uuid>.glb` files only; production Cloudinary model URLs require `res.cloudinary.com`.

## Vercel deployment

Create a Vercel project with `server/` as its Root Directory. The API runs through `api/index.js`; the `/api/:path*` rewrite in `server/vercel.json` sends every API path to it, while files such as `api/cron/*.js` still take precedence. Configure the production variables from `.env.example`, including MongoDB, Redis, live Paystack keys, `CRON_SECRET`, and Cloudinary credentials. SMTP is optional; email delivery is skipped until configured. `TRUST_PROXY=1` is required for Vercel's proxy. On Vercel Hobby, use an external HTTP scheduler: call `GET /api/cron/expire-payments` every five minutes and `GET /api/cron/cleanup-unverified` hourly, sending `Authorization: Bearer <CRON_SECRET>` with each request. Create a second Vercel project from the same repository with `client/` as its Root Directory, set `VITE_API_URL=/api`, and allow `res.cloudinary.com` in `VITE_MODEL_URL_ALLOWED_HOSTS`. The `/api/:path*` rewrite in `client/vercel.json` points to the server project and keeps browser API and cookie requests same-origin.

Uploads go directly from the browser to Cloudinary using short-lived signed requests; the API verifies each uploaded asset before saving its URL. Never expose `CLOUDINARY_API_SECRET` or other server credentials as `VITE_*` variables.

To enable account verification, password reset, and order email delivery later, set `SMTP_HOST` and `MAIL_FROM` (plus `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` if required by the provider). With SMTP unset, those messages are explicitly skipped and logged.

## Seed development data

With MongoDB running and the environment configured, run `npm run seed`. The script safely inserts the three development accounts, three delivery zones, two discounts, and twelve sample products. The password for all three accounts is `Passw0rd!123`.

## Shared backend helpers

Commerce modules import the shared contract helpers from:

- `src/models/index.js`: `User`, `Product`, `Cart`, `Order`, `Transaction`, `Discount`, `DeliveryZone`, `Review`, `ReturnRequest`, `AuditLog`
- `src/middleware/auth.js`: `authenticate`, `authorize(...roles)`
- `src/middleware/validate.js`: `validate({ body, query, params })`
- `src/middleware/errorHandler.js`: API error-envelope handler
- `src/utils/ApiError.js`: `ApiError(status, code, message, details?)`
- `src/utils/asyncHandler.js`: `asyncHandler(fn)`
- `src/utils/respond.js`: `ok(res, data, { message, meta, status })`
- `src/utils/paginate.js`: `parsePagination(query)`, `buildMeta(page, limit, total)`
- `src/utils/audit.js`: `logAudit(req, { action, entity, entityId, meta })`
- `src/utils/mailer.js`: `sendMail({ to, subject, html })`

All success responses use the shared envelope and all errors are normalized by the final error handler.
