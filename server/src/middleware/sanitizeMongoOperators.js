const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeMongoOperatorKeys(value) {
  if (Array.isArray(value)) return value.map(sanitizeMongoOperatorKeys);
  if (!value || typeof value !== 'object') return value;

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;

  const sanitized = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    if (key.startsWith('$') || key.includes('.') || unsafeKeys.has(key)) continue;
    sanitized[key] = sanitizeMongoOperatorKeys(nestedValue);
  }
  return sanitized;
}

export function sanitizeMongoOperators(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeMongoOperatorKeys(req.body);
  }
  Object.defineProperty(req, 'query', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: sanitizeMongoOperatorKeys(req.query),
  });
  return next();
}
