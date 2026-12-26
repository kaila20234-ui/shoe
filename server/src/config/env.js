import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadEnv() {
  const filename = resolve(process.cwd(), '.env');
  if (!existsSync(filename)) return;
  for (const line of readFileSync(filename, 'utf8').split(/\r?\n/)) {
    const entry = line.trim();
    if (!entry || entry.startsWith('#')) continue;
    const separator = entry.indexOf('=');
    if (separator < 1) continue;
    const key = entry.slice(0, separator).trim();
    let value = entry.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv();

const trustProxyValue = process.env.TRUST_PROXY?.trim();

function parseTrustProxy(value) {
  if (!value) return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return /^\d+$/.test(value) ? Number(value) : value;
}

export const config = {
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  trustProxy: parseTrustProxy(trustProxyValue),
  modelUrlAllowedHosts: (process.env.MODEL_URL_ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  extraCorsOrigins: (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  mailFrom: process.env.MAIL_FROM || 'Shoe Store <no-reply@shoestore.test>',
  smtp: {
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
};

export function validateEnvironment(env = process.env) {
  const required = ['JWT_SECRET', 'MONGODB_URI', 'PAYSTACK_SECRET_KEY', 'PAYSTACK_PUBLIC_KEY'];
  if (env.NODE_ENV === 'production') {
    required.push(
      'CLIENT_URL',
      'SMTP_HOST',
      'MAIL_FROM',
      'REDIS_URL',
      'MFA_ENCRYPTION_KEY',
      'TRUST_PROXY',
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'CRON_SECRET',
    );
  }
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  const jwtSecret = env.JWT_SECRET?.trim();
  if (jwtSecret && Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be at least 32 bytes');
  }
  if (jwtSecret && (
    /changeme|change-me|secret|password|placeholder|replace|example|sample|dummy/i.test(jwtSecret)
    || new Set(jwtSecret).size < 8
  )) {
    throw new Error('JWT_SECRET must be a non-placeholder random secret');
  }

  if (env.NODE_ENV === 'production') {
    let mongoUrl;
    try {
      mongoUrl = new URL(env.MONGODB_URI);
    } catch {
      throw new Error('MONGODB_URI must be a valid MongoDB connection string');
    }
    const usesTls = mongoUrl.protocol === 'mongodb+srv:'
      || (mongoUrl.protocol === 'mongodb:'
        && ['tls', 'ssl'].some((key) => ['true', '1'].includes(mongoUrl.searchParams.get(key)?.toLowerCase())));
    if (!usesTls) throw new Error('MONGODB_URI must use TLS in production');
    if (!env.PAYSTACK_SECRET_KEY?.startsWith('sk_live_')) {
      throw new Error('PAYSTACK_SECRET_KEY must use a live Paystack key in production');
    }
  }

  if (env.CLIENT_URL?.trim()) {
    let clientUrl;
    try {
      clientUrl = new URL(env.CLIENT_URL);
    } catch {
      throw new Error('CLIENT_URL must be a valid absolute URL');
    }
    for (const origin of (env.CORS_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean)) {
      let parsedOrigin;
      try {
        parsedOrigin = new URL(origin);
      } catch {
        throw new Error('CORS_ALLOWED_ORIGINS must contain comma-separated origins');
      }
      if (origin.includes('*')
        || parsedOrigin.origin !== origin
        || parsedOrigin.username
        || parsedOrigin.password
        || (env.NODE_ENV === 'production' && parsedOrigin.protocol !== 'https:')) {
        throw new Error('CORS_ALLOWED_ORIGINS must contain exact origins without paths or credentials');
      }
    }
    for (const host of (env.MODEL_URL_ALLOWED_HOSTS || '').split(',').map((value) => value.trim()).filter(Boolean)) {
      let parsedHost;
      try {
        parsedHost = new URL(`https://${host}`);
      } catch {
        throw new Error('MODEL_URL_ALLOWED_HOSTS must contain comma-separated hostnames');
      }
      if (host.includes('*')
        || parsedHost.hostname !== host.toLowerCase()
        || parsedHost.port
        || parsedHost.pathname !== '/') {
        throw new Error('MODEL_URL_ALLOWED_HOSTS must contain hostnames only, without ports, paths, or wildcards');
      }
    }
    if (clientUrl.protocol !== 'http:' && clientUrl.protocol !== 'https:') {
      throw new Error('CLIENT_URL must use HTTP or HTTPS');
    }
    if (env.NODE_ENV === 'production' && clientUrl.protocol !== 'https:') {
      throw new Error('CLIENT_URL must use HTTPS in production');
    }
  }
  if (env.NODE_ENV === 'production' && env.PAYSTACK_SECRET_KEY === 'sk_test_local_simulated') {
    throw new Error('The simulated Paystack secret cannot be used in production');
  }
  if (env.MFA_ENCRYPTION_KEY?.trim()
    && Buffer.byteLength(env.MFA_ENCRYPTION_KEY.trim(), 'utf8') < 32) {
    throw new Error('MFA_ENCRYPTION_KEY must be at least 32 bytes');
  }
  const expirationMinutes = Number(env.PENDING_PAYMENT_EXPIRATION_MINUTES ?? 30);
  if (!Number.isInteger(expirationMinutes) || expirationMinutes <= 0) {
    throw new Error('PENDING_PAYMENT_EXPIRATION_MINUTES must be a positive integer');
  }
}
