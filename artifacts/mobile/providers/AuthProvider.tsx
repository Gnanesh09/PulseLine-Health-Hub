/**
 * Sign-in state for the whole app.
 * - Restores the saved token on launch.
 * - `signIn(token)` after login / demo login / sign-up.
 * - `signOut()` clears the token and every cached query.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { logout } from '@workspace/api-client-react';
import { loadToken, saveToken } from '@/lib/session';

type AuthState = {
  ready: boolean;
  signedIn: boolean;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    loadToken()
      .then((t) => setSignedIn(!!t))
      .finally(() => setReady(true));
  }, []);

  const signIn = useCallback(
    async (token: string) => {
      await saveToken(token);
      queryClient.clear();
      setSignedIn(true);
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    logout().catch(() => {});
    await saveToken(null);
    queryClient.clear();
    setSignedIn(false);
  }, [queryClient]);

  const value = useMemo(() => ({ ready, signedIn, signIn, signOut }), [ready, signedIn, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
