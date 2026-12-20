import type { Role } from '../types';

export type AuthSession = 'customer' | 'staff';

const accessTokens: Partial<Record<AuthSession, string>> = {};
const tokenListeners: Partial<Record<AuthSession, Set<(token: string | null) => void>>> = {};

export function getAccessToken(session: AuthSession): string | null {
  return accessTokens[session] ?? null;
}

export function setAccessToken(session: AuthSession, token: string | null): void {
  if (token) accessTokens[session] = token;
  else delete accessTokens[session];
  for (const listener of tokenListeners[session] ?? []) listener(token);
}

export function subscribeAccessToken(session: AuthSession, listener: (token: string | null) => void): () => void {
  tokenListeners[session] ??= new Set();
  tokenListeners[session].add(listener);
  return () => tokenListeners[session]?.delete(listener);
}

export function roleBelongsToSession(role: Role, session: AuthSession): boolean {
  return session === 'customer' ? role === 'customer' : role === 'admin' || role === 'owner';
}

export function sessionForRequest(url: string | undefined, pagePath: string): AuthSession | null {
  if (!url) return null;

  const path = new URL(url, window.location.origin).pathname.replace(/^\/api(?=\/)/, '');
  if (/^\/auth\/(login|admin\/login|register|verify-email|resend-verification|forgot-password|reset-password|refresh|admin\/refresh|logout|admin\/logout)$/.test(path)) return null;
  if (/^\/(admin|owner|audit-logs)(\/|$)/.test(path)) return 'staff';
  if (path.startsWith('/auth/')) {
    return pagePath.startsWith('/admin') || pagePath.startsWith('/owner') ? 'staff' : 'customer';
  }
  return 'customer';
}
