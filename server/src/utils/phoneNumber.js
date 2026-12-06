export function normalizePhoneNumber(value) {
  if (typeof value !== 'string') return value;

  const compact = value.trim().replace(/[\s().-]/g, '');
  const digits = compact.startsWith('+') ? compact.slice(1) : compact;
  if (/^0\d{10}$/.test(digits)) return `+234${digits.slice(1)}`;
  if (/^00234\d{10}$/.test(digits)) return `+${digits.slice(2)}`;
  if (/^2340\d{10}$/.test(digits)) return `+234${digits.slice(4)}`;
  if (/^234\d{10}$/.test(digits)) return `+${digits}`;
  return compact;
}
