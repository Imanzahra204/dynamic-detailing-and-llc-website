import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type AdminRole = 'owner' | 'admin' | 'staff';

export interface AdminAuthUser {
  id: string;
  email: string;
  displayName: string;
  role: AdminRole;
}

export interface AuthDiagnostics {
  projectHost: string | null;
  authReachable: boolean;
  authApiKeyValid: boolean;
  emailProviderEnabled: boolean | null;
}

interface AuthContextValue {
  user: AdminAuthUser | null;
  isAdmin: boolean;
  authReady: boolean;
  authError: string | null;
  authErrorCode: string | null;
  unauthorizedEmail: string | null;
  supabaseConfigured: boolean;
  adminProfilesReady: boolean;
  authDiagnostics: AuthDiagnostics;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<string>;
  updateRecoveredPassword: (
    accessToken: string,
    refreshToken: string,
    newPassword: string
  ) => Promise<string>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  clearAuthState: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

const DEFAULT_DIAGNOSTICS: AuthDiagnostics = {
  projectHost: null,
  authReachable: true,
  authApiKeyValid: true,
  emailProviderEnabled: null,
};

async function parseJsonResponse<T>(res: Response): Promise<{ okJson: boolean; data: T }> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return { okJson: false, data: {} as T };
  }
  try {
    const parsed = (await res.json()) as T;
    return { okJson: true, data: parsed };
  } catch {
    return { okJson: false, data: {} as T };
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminAuthUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [adminProfilesReady, setAdminProfilesReady] = useState(true);
  const [authDiagnostics, setAuthDiagnostics] = useState<AuthDiagnostics>(DEFAULT_DIAGNOSTICS);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/auth/session', {
        method: 'GET',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const { okJson, data } = await parseJsonResponse<{
        authenticated?: boolean;
        isAdmin?: boolean;
        user?: AdminAuthUser | null;
        configured?: boolean;
        projectHost?: string | null;
        adminProfilesReady?: boolean;
        authReachable?: boolean;
        authApiKeyValid?: boolean;
        emailProviderEnabled?: boolean | null;
        unauthorizedAccount?: boolean;
        email?: string | null;
        error?: string;
        errorCode?: string;
      }>(res);

      if (!okJson) {
        setUser(null);
        setIsAdmin(false);
        return;
      }

      setSupabaseConfigured(data.configured !== false);
      setAdminProfilesReady(data.adminProfilesReady !== false);
      setAuthDiagnostics({
        projectHost: data.projectHost ?? null,
        authReachable: data.authReachable !== false,
        authApiKeyValid: data.authApiKeyValid !== false,
        emailProviderEnabled:
          typeof data.emailProviderEnabled === 'boolean' ? data.emailProviderEnabled : null,
      });

      if (data.authenticated && data.isAdmin && data.user) {
        setUser(data.user);
        setIsAdmin(true);
        setUnauthorizedEmail(null);
        setAuthError(null);
        setAuthErrorCode(null);
      } else {
        setUser(null);
        setIsAdmin(false);
        if (data.unauthorizedAccount && data.email) {
          setUnauthorizedEmail(data.email);
          if (data.error) setAuthError(data.error);
          if (data.errorCode) setAuthErrorCode(data.errorCode);
        } else if (data.error) {
          setAuthError(data.error);
          if (data.errorCode) setAuthErrorCode(data.errorCode);
        }
      }
    } catch {
      setUser(null);
      setIsAdmin(false);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setAuthErrorCode(null);
    setUnauthorizedEmail(null);

    let res: Response;
    try {
      res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
    } catch {
      const msg =
        'Unable to reach the authentication server. Check your network connection or refresh the page and try again.';
      setUser(null);
      setIsAdmin(false);
      setAuthError(msg);
      setAuthErrorCode('network_unreachable');
      throw new Error(msg);
    }

    const { okJson, data } = await parseJsonResponse<{
      authenticated?: boolean;
      isAdmin?: boolean;
      user?: AdminAuthUser;
      unauthorizedAccount?: boolean;
      email?: string;
      configured?: boolean;
      adminProfilesReady?: boolean;
      stage?: string;
      errorCode?: string;
      error?: string;
    }>(res);

    if (!okJson) {
      const msg = `Authentication server returned an unexpected response (HTTP ${res.status}). Refresh the page and try again.`;
      setUser(null);
      setIsAdmin(false);
      setAuthError(msg);
      setAuthErrorCode(`http_${res.status}`);
      throw new Error(msg);
    }

    if (typeof data.configured === 'boolean') {
      setSupabaseConfigured(data.configured);
    }
    if (typeof data.adminProfilesReady === 'boolean') {
      setAdminProfilesReady(data.adminProfilesReady);
    }

    if (!res.ok || !data.authenticated || !data.isAdmin || !data.user) {
      setUser(null);
      setIsAdmin(false);
      const code = data.errorCode || `http_${res.status}`;
      setAuthErrorCode(code);

      if (data.unauthorizedAccount) {
        setUnauthorizedEmail(data.email || email.trim());
        const msg =
          data.error ||
          'Supabase Authentication succeeded, but this account does not have an active administrator profile in public.admin_profiles.';
        setAuthError(msg);
        throw new Error(msg);
      }

      const msg =
        data.error ||
        `Authentication request failed (HTTP ${res.status}, ${code}). Verify your Supabase Authentication configuration and credentials.`;
      setAuthError(msg);
      throw new Error(msg);
    }

    setUser(data.user);
    setIsAdmin(true);
    setUnauthorizedEmail(null);
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<string> => {
    setAuthError(null);
    setAuthErrorCode(null);
    let res: Response;
    try {
      res = await fetch('/api/admin/auth/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch {
      const msg = 'Unable to reach the server to send a password reset email.';
      setAuthError(msg);
      setAuthErrorCode('network_unreachable');
      throw new Error(msg);
    }

    const { data } = await parseJsonResponse<{
      ok?: boolean;
      message?: string;
      error?: string;
    }>(res);

    if (!res.ok) {
      const msg = data.error || `Unable to send password reset email (HTTP ${res.status}).`;
      setAuthError(msg);
      throw new Error(msg);
    }

    return (
      data.message ||
      'If an administrator account exists for that email, a Supabase password reset link has been sent.'
    );
  }, []);

  const updateRecoveredPassword = useCallback(
    async (accessToken: string, refreshToken: string, newPassword: string): Promise<string> => {
      setAuthError(null);
      setAuthErrorCode(null);
      let res: Response;
      try {
        res = await fetch('/api/admin/auth/update-password', {
          method: 'POST',
          credentials: 'include',
          headers: JSON_HEADERS,
          body: JSON.stringify({
            accessToken,
            refreshToken,
            newPassword,
          }),
        });
      } catch {
        const msg = 'Unable to reach the server to update your password.';
        setAuthError(msg);
        setAuthErrorCode('network_unreachable');
        throw new Error(msg);
      }

      const { data } = await parseJsonResponse<{
        ok?: boolean;
        message?: string;
        error?: string;
      }>(res);

      if (!res.ok) {
        const msg = data.error || 'Unable to update password. Request a new password reset link.';
        setAuthError(msg);
        throw new Error(msg);
      }

      return data.message || 'Password updated successfully. Sign in with your new password.';
    },
    []
  );

  const signOut = useCallback(async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    setUnauthorizedEmail(null);
    try {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: JSON_HEADERS,
      });
    } finally {
      setUser(null);
      setIsAdmin(false);
    }
  }, []);

  const clearAuthState = useCallback(() => {
    setAuthError(null);
    setAuthErrorCode(null);
    setUnauthorizedEmail(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        authReady,
        authError,
        authErrorCode,
        unauthorizedEmail,
        supabaseConfigured,
        adminProfilesReady,
        authDiagnostics,
        signInWithEmail,
        sendPasswordReset,
        updateRecoveredPassword,
        signOut,
        refreshSession,
        clearAuthState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
