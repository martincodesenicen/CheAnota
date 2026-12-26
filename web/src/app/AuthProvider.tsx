import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { setUnauthorizedListener } from '@/common/api/client';
import { isApiError } from '@/common/api/errors';
import type { AuthResponse, UserProfile } from '@/common/api/types';
import {
  clearStoredSession,
  readStoredSession,
  saveStoredSession,
} from '@/common/auth/storage';
import type { StoredSession } from '@/common/auth/storage';
import { authQueryKeys, getCurrentUser } from '@/features/auth/api';

interface AuthContextValue {
  session: StoredSession | null;
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoadingUser: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  signIn: (auth: AuthResponse) => void;
  signOut: (notice?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const MAX_TIMEOUT_MS = 2_147_483_647;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<StoredSession | null>(() => readStoredSession());
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const signOut = useCallback(
    (notice?: string) => {
      clearStoredSession();
      setSession(null);
      queryClient.clear();
      setAuthNotice(notice ?? null);
    },
    [queryClient],
  );

  const signIn = useCallback(
    (auth: AuthResponse) => {
      const nextSession: StoredSession = {
        token: auth.accessToken,
        expiresAtUtc: auth.expiresAtUtc,
      };
      saveStoredSession(nextSession);
      queryClient.clear();
      queryClient.setQueryData(authQueryKeys.me, auth.user);
      setAuthNotice(null);
      setSession(nextSession);
    },
    [queryClient],
  );

  useEffect(() => {
    setUnauthorizedListener(() => {
      setSession(null);
      queryClient.clear();
      setAuthNotice('Tu sesión expiró. Iniciá sesión nuevamente.');
    });
    return () => setUnauthorizedListener(null);
  }, [queryClient]);

  useEffect(() => {
    if (!session) return;

    const checkExpiration = () => {
      const expiresMs = Date.parse(session.expiresAtUtc);
      if (Number.isNaN(expiresMs) || Date.now() >= expiresMs) {
        signOut('Tu sesión expiró. Iniciá sesión nuevamente.');
        return true;
      }
      return false;
    };

    if (checkExpiration()) return;

    const expiresMs = Date.parse(session.expiresAtUtc);
    const remaining = expiresMs - Date.now();
    const timerId = window.setTimeout(checkExpiration, Math.min(remaining, MAX_TIMEOUT_MS));

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkExpiration();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [session, signOut]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'cheanota.auth') {
        const synced = readStoredSession();
        setSession(synced);
        if (!synced) {
          queryClient.clear();
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [queryClient]);

  const userQuery = useQuery({
    queryKey: authQueryKeys.me,
    queryFn: ({ signal }) => getCurrentUser(signal),
    enabled: session !== null,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (session && isApiError(userQuery.error) && userQuery.error.status === 404) {
      signOut('No se encontró la cuenta asociada a esta sesión.');
    }
  }, [session, userQuery.error, signOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session ? (userQuery.data ?? null) : null,
      isAuthenticated: session !== null,
      isLoadingUser: session !== null && userQuery.isPending,
      authNotice,
      clearAuthNotice,
      signIn,
      signOut,
    }),
    [
      session,
      userQuery.data,
      userQuery.isPending,
      authNotice,
      clearAuthNotice,
      signIn,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }
  return ctx;
}