import { createHash } from 'node:crypto';
import { decrementRateLimit, incrementRateLimit } from '../utils/redis.js';
import ApiError from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

export function requestRateLimit({
  windowMs = 15 * 60 * 1000,
  max = 100,
  message = 'Too many requests; try again later',
  increment = incrementRateLimit,
} = {}) {
  return async (req, res, next) => {
    try {
      const identifier = createHash('sha256')
        .update(`${req.ip}:${req.method}:${req.baseUrl}${req.path}`)
        .digest('hex');
      const { count, ttl } = await increment(`rate-limit:${identifier}`, windowMs);
      if (count > max) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(ttl / 1000))));
        return res.status(429).json({
          success: false,
          error: { code: 'CONFLICT', message },
        });
      }
      return next();
    } catch (error) {
      logger.error('Redis-backed rate limit failed.', error);
      return next(new ApiError(503, 'INTERNAL', 'Request protection is temporarily unavailable'));
    }
  };
}

export function failedLoginRateLimit({
  windowMs = 15 * 60 * 1000,
  max = 5,
  message = 'Too many sign-in attempts for this account; try again later',
  increment = incrementRateLimit,
  decrement = decrementRateLimit,
} = {}) {
  return async (req, res, next) => {
    try {
      const email = String(req.body.email).trim().toLowerCase();
      const identifier = createHash('sha256')
        .update(`${req.ip}:${email}`)
        .digest('hex');
      const key = `failed-login:${identifier}`;
      const { count, ttl } = await increment(key, windowMs);
      if (count > max) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(ttl / 1000))));
        return res.status(429).json({
          success: false,
          error: { code: 'CONFLICT', message },
        });
      }

      res.once('finish', async () => {
        if (res.statusCode === 401) return;
        try {
          await decrement(key);
        } catch (error) {
          logger.error('Unable to update failed-login rate limit.', error);
        }
      });
      return next();
    } catch (error) {
      logger.error('Failed-login rate limit failed.', error);
      return next(new ApiError(503, 'INTERNAL', 'Sign-in protection is temporarily unavailable'));
    }
  };
}
