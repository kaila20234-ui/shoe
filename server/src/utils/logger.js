const sensitiveField = /email|token|jwt|password|authorization|cookie|secret|api.?key/i;
const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const jwtPattern = /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const bearerPattern = /\bBearer\s+[^\s,;]+/gi;
const credentialPattern = /\b(bearer|authorization|cookie|password|secret|(?:reset|refresh|access)?_?token)\s*[:=]\s*[^,\s;]+/gi;

function redactText(value) {
  return value
    .replace(emailPattern, '[REDACTED_EMAIL]')
    .replace(jwtPattern, '[REDACTED_TOKEN]')
    .replace(bearerPattern, 'Bearer [REDACTED]')
    .replace(credentialPattern, '$1=[REDACTED]');
}

function redactValue(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactText(value);
  if (value instanceof Error) {
    return {
      name: redactText(value.name),
      message: redactText(value.message),
    };
  }
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, seen));

  const sanitized = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    sanitized[redactText(key)] = sensitiveField.test(key)
      ? '[REDACTED]'
      : redactValue(nestedValue, seen);
  }
  return sanitized;
}

export const logger = {
  error(message, details) {
    console.error(redactText(String(message)), details === undefined ? undefined : redactValue(details));
  },
};
