import { createHash } from 'node:crypto';
import { incrementRateLimit } from '../utils/redis.js';
import ApiError from '../utils/ApiError.js';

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
      console.error('Redis-backed rate limit failed:', error);
      return next(new ApiError(503, 'INTERNAL', 'Request protection is temporarily unavailable'));
    }
  };
}
