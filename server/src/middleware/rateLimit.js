export function requestRateLimit({
  windowMs = 15 * 60 * 1000,
  max = 100,
  message = 'Too many requests; try again later',
} = {}) {
  const requests = new Map();
  let nextCleanup = Date.now() + windowMs;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [ip, entry] of requests) {
        if (entry.resetAt <= now) requests.delete(ip);
      }
      nextCleanup = now + windowMs;
    }
    const key = req.ip;
    const current = requests.get(key);
    if (!current || current.resetAt <= now) {
      requests.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (current.count >= max) {
      res.setHeader('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)));
      return res.status(429).json({
        success: false,
        error: { code: 'CONFLICT', message },
      });
    }

    current.count += 1;
    return next();
  };
}
