import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { basename, extname } from 'node:path';
import { uploadsDirectory } from './config/uploads.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { enforceMaintenanceMode } from './middleware/maintenance.js';
import { requestRateLimit } from './middleware/rateLimit.js';
import { sanitizeMongoOperators } from './middleware/sanitizeMongoOperators.js';
import { config } from './config/env.js';
import routes from './routes.js';
import asyncHandler from './utils/asyncHandler.js';
import ApiError from './utils/ApiError.js';

const app = express();
app.set('trust proxy', config.trustProxy);
const complaintRateLimit = requestRateLimit({
  max: 10,
  message: 'Too many complaint messages; try again later',
});
app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'no-referrer' },
  strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true, preload: true },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      connectSrc: [
        "'self'",
        'https://api.paystack.co',
        'https://checkout.paystack.com',
        ...config.modelUrlAllowedHosts.map((host) => `https://${host}`),
      ],
      imgSrc: [
        "'self'",
        'data:',
        ...config.modelUrlAllowedHosts.map((host) => `https://${host}`),
      ],
      styleSrc: ["'self'"],
      workerSrc: ["'self'", 'blob:'],
    },
  },
}));
app.use((_req, res, next) => {
  res.setHeader(
    'Permissions-Policy',
    'accelerometer=(), ambient-light-sensor=(), autoplay=(), battery=(), camera=(), clipboard-read=(), clipboard-write=(), display-capture=(), document-domain=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), publickey-credentials-get=(), serial=(), usb=(), xr-spatial-tracking=()',
  );
  return next();
});
const allowedOrigins = new Set(
  [config.clientUrl, ...config.extraCorsOrigins].map((origin) => new URL(origin).origin),
);
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && !allowedOrigins.has(origin)) {
    return next(new ApiError(403, 'FORBIDDEN', 'Request origin is not allowed'));
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, x-paystack-signature, x-complaint-token');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(origin ? 204 : 403);
  return next();
});
app.use(morgan('dev'));
app.use('/api/complaints', (req, res, next) => {
  if (req.method !== 'POST') return next();
  return complaintRateLimit(req, res, next);
});
app.use('/api/payments/paystack/webhook', express.raw({ type: 'application/json', limit: '1mb' }));
app.use(express.json({ limit: '100kb' }));
app.use(sanitizeMongoOperators);
app.use('/api', asyncHandler(enforceMaintenanceMode));
app.use('/uploads', express.static(uploadsDirectory, {
  dotfiles: 'deny',
  index: false,
  setHeaders(res, filePath) {
    const fileName = basename(filePath);
    const hasUuidName = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.[a-z0-9]+$/i.test(fileName);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox");
    res.setHeader('Cache-Control', hasUuidName
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate');
    if (extname(filePath).toLowerCase() === '.glb') {
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    }
  },
}));
app.use('/api', routes);
app.use(notFound);
app.use(errorHandler);

export default app;
