# Shoe Store

An online shoe store with a customer storefront, admin dashboard, and Node.js/Express API backed by MongoDB. Customers can browse products, check out as guests or signed-in users, and pay through Paystack. Admins manage the catalog, orders, stock, discounts, delivery zones, returns, and newsletter subscribers.

## Tech stack

- Client: React, TypeScript, Vite, React Router, and Three.js / React Three Fiber for product previews
- Server: Node.js 20.19+, Express, Mongoose, and MongoDB
- Payments: Paystack checkout and signed webhooks
- Tests: Node's built-in test runner

## Prerequisites

- Node.js 20.19+ and npm
- MongoDB, local or hosted
- A Paystack account and keys for production payments

## Local setup

Install dependencies and copy the example environment files:

```powershell
cd server
npm ci
Copy-Item .env.example .env
cd ..\client
npm ci
Copy-Item .env.example .env
```

In `server/.env`, set `MONGODB_URI` and a long random `JWT_SECRET`. The example uses `PAYSTACK_SECRET_KEY=sk_test_local_simulated`; keep `NODE_ENV=development` to use the local simulated payment flow. The server requires `PAYSTACK_PUBLIC_KEY` to be set as well, even though the current client redirects to Paystack's returned authorization URL. `PENDING_PAYMENT_EXPIRATION_MINUTES` defaults to 30.

There is no seed script or public first-admin creation route. Registration always creates a customer, while the admin-creation endpoint requires an existing admin. To bootstrap a development admin, register a user through the storefront, stop before exposing the app publicly, and promote that account directly in the configured MongoDB database:

```javascript
db.users.updateOne(
  { email: "admin@example.com" },
  { $set: { role: "admin" } }
)
```

Confirm that the update matched one user, then sign in through the admin login page. For production, provision the first admin through a controlled database operation and remove access to that operation afterward.

Run the API and client in separate terminals:

```powershell
cd server
npm run dev
```

```powershell
cd client
npm run dev
```

The client runs at `http://localhost:5173` and the API at `http://localhost:5000`. Set `VITE_API_URL` in `client/.env` if the API uses a different URL.

## Tests and build

```powershell
cd server
npm run lint
npm test
```

```powershell
cd client
npm run lint
npm run typecheck
npm test
npm run build
```

The server is JavaScript-only and has no separate TypeScript typecheck; its lint and test commands provide static and runtime validation. The optional end-to-end smoke script requires a running server and MongoDB, verified customer, admin, and owner JWTs (`CUSTOMER_TOKEN`, `ADMIN_TOKEN`, and `OWNER_TOKEN`), an active in-stock product, and a Lagos delivery zone:

```powershell
cd server
node src/scripts/e2e-smoke.js
```

## Payments

In local development, the exact `sk_test_local_simulated` secret uses the built-in simulated Paystack flow. No Paystack network request is made; payment verification succeeds locally, and webhooks can be exercised by the tests or smoke script. The server's expiry job runs every five minutes; it expires unpaid Paystack orders older than `PENDING_PAYMENT_EXPIRATION_MINUTES` (30 minutes by default) and releases their reserved stock and discount use.

Admins can update public store contact details, payment availability, newsletter signup, and customer registration under **Admin → Settings**. Payment keys and optional SMTP credentials remain server environment variables. Until SMTP is configured, account verification, password reset, and order email delivery is skipped and logged; customers will not receive those messages.

In production, set real Paystack secret and public keys and `NODE_ENV=production`. Configure the webhook in the Paystack dashboard to deliver events to:

```text
https://<your-api-host>/api/payments/paystack/webhook
```

Set `CLIENT_URL` to the deployed storefront URL and choose a positive `PENDING_PAYMENT_EXPIRATION_MINUTES` value if the 30-minute default is unsuitable. Never use the simulated key in production.

## Admin product uploads

Admins create and edit products in the dashboard. Product photos (maximum 5 MB) and `.glb` models (maximum 20 MB) upload to local disk during development and directly to Cloudinary in production. Models can also be linked using an allowlisted HTTPS `.glb` or `.gltf` URL. Draco- and Meshopt-compressed models are supported; the Draco decoder is served locally with the client. Upload progress and errors are shown in the editor; clear the model URL to remove a model from a product.

Local uploads are served from `/uploads`; production uploads are stored on Cloudinary and saved as HTTPS asset URLs.

## Maintenance mode

Admins can enable or disable maintenance mode from **Admin → Maintenance mode**. The setting is stored in MongoDB, the storefront displays a maintenance notice, and customer-facing API requests return HTTP 503 while it is enabled. Admins can continue to use the dashboard to restore service; health checks and Paystack webhooks also remain available.

## Deployment checklist

- Set `NODE_ENV=production` and use strong, unique secrets.
- Configure real Paystack keys and the webhook URL above.
- Set `CLIENT_URL` to the exact HTTPS storefront origin and serve the app and uploaded/model assets over HTTPS.
- Deploy `server/` and `client/` as separate Vercel projects from this repository. Set the server project's Root Directory to `server/`, and the client project's Root Directory to `client/`. The API rewrite in `client/vercel.json` must use the server project's exact Vercel origin. Set `VITE_API_URL=/api` in the client project and deploy it. The rewrite keeps API and cookie requests same-origin from the browser. Add `res.cloudinary.com` to the client's `VITE_MODEL_URL_ALLOWED_HOSTS`; the server uses the same host in `MODEL_URL_ALLOWED_HOSTS`.
- Configure the production environment variables in `server/.env.example` in the server Vercel project. In particular, use MongoDB Atlas, managed Redis, Cloudinary credentials, a random `CRON_SECRET`, a random `MFA_ENCRYPTION_KEY`, and live Paystack keys. SMTP is optional; email delivery is skipped until configured. Set `CLIENT_URL` to the exact HTTPS client origin and `TRUST_PROXY=1`. Set `NODE_ENV=production`.
- In the client Vercel project, set `VITE_API_URL=/api`, `VITE_CLOUDINARY_CLOUD_NAME` to the Cloudinary cloud name, and `VITE_MODEL_URL_ALLOWED_HOSTS=res.cloudinary.com`.
- On Vercel Hobby, configure an external HTTP scheduler for `GET https://<server-domain>/api/cron/expire-payments` every five minutes and `GET https://<server-domain>/api/cron/cleanup-unverified` hourly. Send `Authorization: Bearer <CRON_SECRET>` with both requests. Keep `CRON_SECRET` private; the endpoints reject requests without it.
- `client/vercel.json` applies the production CSP, HSTS, no-referrer, nosniff, and Permissions-Policy headers. The API independently enforces its CSP/CORS policy and serves uploads with a restrictive CSP; GLB downloads are attachments and only UUID-named uploads receive long-lived caching.
- Configure SMTP when ready to enable account verification, password reset, and order email delivery. If the previous version created a unique phone index in your database, run `npm run db:drop-phone-unique-index` once from `server/`.
- Expired, unverified customer accounts are automatically removed by the hourly cleanup job.
- Use a production MongoDB URI and configure regular database backups.
- Product images, avatars, and GLB files upload directly to Cloudinary so they persist across serverless invocations. Configure Cloudinary's usage limits and backups for your account.
- Review [SECURITY.md](./SECURITY.md) for private vulnerability reporting and [docs/security.md](./docs/security.md) for session policy, production settings, headers, and the pre-deploy checklist.
