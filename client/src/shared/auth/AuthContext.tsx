import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiClientError } from '../api/client';
import type { AuthPayload, User } from '../types';
import {
  getAccessToken,
  roleBelongsToSession,
  setAccessToken,
  subscribeAccessToken,
  type AuthSession,
} from './session';

interface LoginResponse {
  token?: string;
  user?: User;
  mfaRequired?: boolean;
  mfaSetupRequired?: boolean;
  otpauthUrl?: string;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string, mfaCode?: string) => Promise<User | null>;
  register: (input: { name: string; email: string; password: string; phone?: string }) => Promise<{ email: string }>;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
  mfaRequired: boolean;
  mfaSetupUrl: string | null;
}

const CustomerAuthContext = createContext<AuthContextValue | null>(null);
const StaffAuthContext = createContext<AuthContextValue | null>(null);

function useSessionAuth(session: AuthSession): AuthContextValue {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => getAccessToken(session));
  const [isLoading, setIsLoading] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaSetupUrl, setMfaSetupUrl] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    if (!getAccessToken(session)) {
      setUser(null);
      setToken(null);
      return null;
    }
    const response = await api.get<User>('/auth/me', { authSession: session });
    if (!roleBelongsToSession(response.data.role, session)) {
      setAccessToken(session, null);
      setUser(null);
      setToken(null);
      return null;
    }
    setUser(response.data);
    setToken(getAccessToken(session));
    return response.data;
  }, [session]);

  useEffect(() => {
    let active = true;
    const refreshPath = session === 'staff' ? '/auth/admin/refresh' : '/auth/refresh';
    api.post<AuthPayload>(refreshPath, {}, { authSession: session, skipAuthRefresh: true })
      .then(({ data }) => {
        if (!active) return;
        if (!roleBelongsToSession(data.user.role, session)) {
          setAccessToken(session, null);
          setUser(null);
          setToken(null);
          return;
        }
        setAccessToken(session, data.token);
        setUser(data.user);
      })
      .catch((error: unknown) => {
        if (active) setUser(null);
        if (!(error instanceof ApiClientError) || error.status !== 401) {
          console.error('Unable to restore the current session.', error);
        }
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    return subscribeAccessToken(session, setToken);
  }, [session]);

  const applyAuth = useCallback((payload: AuthPayload) => {
    setAccessToken(session, payload.token);
    setUser(payload.user);
    setIsLoading(false);
    return payload.user;
  }, [session]);

  const login = useCallback(async (email: string, password: string, mfaCode?: string) => {
    const loginPath = session === 'staff' ? '/auth/admin/login' : '/auth/login';
    const { data } = await api.post<LoginResponse>(loginPath, {
      email,
      password,
      ...(mfaCode ? { mfaCode } : {}),
    });
    const accessToken = data.token;
    const loggedInUser = data.user;
    if (!accessToken || !loggedInUser) {
      setMfaRequired(Boolean(data.mfaRequired || data.mfaSetupRequired));
      setMfaSetupUrl(data.mfaSetupRequired ? data.otpauthUrl ?? null : null);
      return null;
    }
    if (!roleBelongsToSession(loggedInUser.role, session)) {
      throw new ApiClientError(
        'FORBIDDEN',
        session === 'customer'
          ? 'This account does not have customer access.'
          : 'This account does not have staff access.',
        403,
      );
    }
    setMfaRequired(false);
    setMfaSetupUrl(null);
    return applyAuth({ token: accessToken, user: loggedInUser });
  }, [applyAuth, session]);

  const register = useCallback(async (input: { name: string; email: string; password: string; phone?: string }) => {
    const { data } = await api.post<{ email: string }>('/auth/register', input);
    return data;
  }, []);

  const logout = useCallback(() => {
    const logoutPath = session === 'staff' ? '/auth/admin/logout' : '/auth/logout';
    setAccessToken(session, null);
    setUser(null);
    setMfaRequired(false);
    setMfaSetupUrl(null);
    void api.post(logoutPath, {}, { authSession: session, skipAuthRefresh: true })
      .catch((error: unknown) => console.error('Unable to revoke the current session.', error));
  }, [session]);

  const value = useMemo(
    () => ({ user, token, isLoading, login, register, logout, refreshUser, mfaRequired, mfaSetupUrl }),
    [user, token, isLoading, login, register, logout, refreshUser, mfaRequired, mfaSetupUrl],
  );

  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const customerAuth = useSessionAuth('customer');
  const staffAuth = useSessionAuth('staff');

  useEffect(() => {
    for (const key of ['shoestore_token', 'shoestore_customer_token', 'shoestore_staff_token']) {
      window.localStorage.removeItem(key);
    }
  }, []);

  return (
    <CustomerAuthContext.Provider value={customerAuth}>
      <StaffAuthContext.Provider value={staffAuth}>{children}</StaffAuthContext.Provider>
    </CustomerAuthContext.Provider>
  );
}

export function useAuth(session: AuthSession): AuthContextValue {
  const customerContext = useContext(CustomerAuthContext);
  const staffContext = useContext(StaffAuthContext);
  const context = session === 'customer' ? customerContext : staffContext;
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
