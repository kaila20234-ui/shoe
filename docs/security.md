# Application security

## Authentication and sessions

- Customers authenticate with an `HS256` access JWT that expires after 15
  minutes. Admin and owner access JWTs expire after 5 minutes.
- Access JWTs are kept in client memory. Refresh tokens are rotated and stored
  in `HttpOnly`, `SameSite=Lax` cookies; cookies are `Secure` in production.
  Customer refresh sessions last 7 days and staff refresh sessions last 8
  hours. Refresh and logout require a matching `Origin` or `Referer`.
- Reuse of a consumed refresh token is rejected and increments the account's
  `tokenVersion`; password changes and resets also increment `tokenVersion`
  and clear stored refresh hashes. Authentication checks that version.
- Admin and owner accounts must enroll TOTP before receiving a staff session.
  `MFA_ENCRYPTION_KEY` encrypts TOTP secrets at rest.
- Five failed account attempts trigger a 15-minute lockout. Redis-backed
  throttling also limits login attempts by IP and normalized email. Owners can
  clear a staff lockout through the owner API or the audited
  `server/src/scripts/clear-staff-lockout.js` recovery script.
- There is currently no self-service or owner API for resetting a lost staff
  authenticator. Clearing a lockout does not reset MFA. Before production,
  operators must establish a controlled, auditable MFA recovery procedure;
  do not improvise by disabling MFA or editing production records.

## Production environment

Production startup requires valid values for `JWT_SECRET`, `MONGODB_URI`,
`REDIS_URL`, `CLIENT_URL`, `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`,
`TRUST_PROXY`, `MFA_ENCRYPTION_KEY`, `SMTP_HOST`, and `MAIL_FROM`.

- Generate `JWT_SECRET` and `MFA_ENCRYPTION_KEY` from at least 32 random bytes.
  Placeholder and low-diversity JWT values are rejected. Never print or commit
  live keys.
- Use a MongoDB URI with TLS (`mongodb+srv://` or explicit `tls=true`) and a
  private Redis service URL.
- Set `CLIENT_URL` to the exact HTTPS storefront origin. `TRUST_PROXY` must be
  explicit and match the actual trusted proxy hop count or CIDR; do not trust
  arbitrary client-provided forwarding headers.
- `PAYSTACK_SECRET_KEY` must start with `sk_live_` in production. Configure
  Paystack's webhook to target
  `https://<api-host>/api/payments/paystack/webhook`.
- `MODEL_URL_ALLOWED_HOSTS` is a comma-separated list of reviewed CDN
  hostnames. An empty value permits only uploaded model paths.
- `CORS_ALLOWED_ORIGINS` may contain only additional exact HTTPS storefront
  origins. Credentials are not allowed with wildcard origins.

## Browser and upload policy

The client CSP is configured in `client/vercel.json`; before deployment,
replace `YOUR-API-DOMAIN` with the exact HTTPS API hostname. The API also
enforces CSP. Both policies use same-origin scripts and styles without
`unsafe-inline` or `unsafe-eval`, deny objects and framing, and restrict
connections and images to the API, Paystack, and configured model hosts.

The client and API set HSTS with `includeSubDomains` and `preload`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: no-referrer`, and a restrictive Permissions-Policy. The API
serves uploads with `default-src 'none'`; GLB files are attachments, and only
UUID-named files receive long-lived immutable cache headers. Keep uploads on
persistent storage and serve production traffic only over HTTPS.

## Pre-deploy checklist

- [ ] Run `npm ci` in both `client/` and `server/`.
- [ ] Run `npm run lint`, `npm test` in both packages, and client
      `npm run typecheck` and `npm run build`.
- [ ] Run `npm audit --audit-level=high` in both packages and resolve or
      explicitly approve remaining advisories before release.
- [ ] Confirm the GitHub Actions security workflow and Gitleaks scan pass.
- [ ] Set all production environment variables; verify TLS MongoDB, Redis,
      HTTPS `CLIENT_URL`, explicit `TRUST_PROXY`, and live Paystack keys.
- [ ] Replace the API placeholder in `client/vercel.json`; review CORS,
      model/CDN allowlists, and response headers on the deployed hosts.
- [ ] Confirm staff TOTP enrollment and a controlled MFA recovery procedure.
- [ ] Verify login rate limits, lockout recovery, audit-log access, Paystack
      webhook signature validation, database backups, and persistent upload
      storage.
- [ ] Confirm `.env`, uploads, private keys, and deployment secrets are not
      tracked or included in build artifacts.
