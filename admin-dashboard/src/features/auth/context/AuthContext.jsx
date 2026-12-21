import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getMeApi, loginApi, logoutApi, registerApi } from "@/features/auth/api/auth.api";
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from "@/shared/api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    const profile = await getMeApi();
    setUser(profile);
    return profile;
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      const hasToken = Boolean(getAccessToken() || getRefreshToken());
      if (!hasToken) {
        if (active) setLoading(false);
        return;
      }

      try {
        const profile = await getMeApi();
        if (active) {
          setUser(profile);
        }
      } catch {
        clearTokens();
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    hydrateSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await loginApi({ email, password });
    setTokens(data.tokens);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await registerApi(payload);
    setTokens(data.tokens);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const refresh = getRefreshToken();
    try {
      if (refresh) {
        await logoutApi(refresh);
      }
    } catch {
      // Clear client session even if server token blacklisting fails
    } finally {
      clearTokens();
      setUser(null);
    }
  }, []);

  const hasPermission = useCallback(
    (code) => {
      if (!code) return true;
      return Boolean(user?.permissions?.includes(code));
    },
    [user]
  );

  const hasAnyPermission = useCallback(
    (codes = []) => {
      if (!codes.length) return true;
      return codes.some((code) => hasPermission(code));
    },
    [hasPermission]
  );

  const hasRole = useCallback(
    (slug) => {
      if (!slug) return false;
      return user?.role?.slug === slug;
    },
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      loading,
      login,
      register,
      logout,
      refreshProfile,
      hasPermission,
      hasAnyPermission,
      hasRole,
    }),
    [
      user,
      loading,
      login,
      register,
      logout,
      refreshProfile,
      hasPermission,
      hasAnyPermission,
      hasRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

export default AuthContext;
