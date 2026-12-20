import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { uploadsDirectory } from './config/uploads.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { enforceMaintenanceMode } from './middleware/maintenance.js';
import { requestRateLimit } from './middleware/rateLimit.js';
import { config } from './config/env.js';
import routes from './routes.js';
import asyncHandler from './utils/asyncHandler.js';

const app = express();
app.set('trust proxy', config.trustProxy);
const complaintRateLimit = requestRateLimit({
  max: 10,
  message: 'Too many complaint messages; try again later',
});
app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      workerSrc: ["'self'", 'blob:'],
    },
  },
}));
app.use((req, res, next) => {
  const allowedOrigins = new Set([
    process.env.CLIENT_URL || 'http://localhost:5173',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);
  const origin = req.get('origin');
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, x-paystack-signature, x-complaint-token');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});
app.use(morgan('dev'));
app.use('/api/complaints', (req, res, next) => {
  if (req.method !== 'POST') return next();
  return complaintRateLimit(req, res, next);
});
app.use('/api/payments/paystack/webhook', express.raw({ type: 'application/json', limit: '1mb' }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', asyncHandler(enforceMaintenanceMode));
app.use('/uploads', express.static(uploadsDirectory, {
  dotfiles: 'deny',
  index: false,
  immutable: true,
  maxAge: '1y',
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
}));
app.use('/api', routes);
app.use(notFound);
app.use(errorHandler);

export default app;
