import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, tokenStore } from "@/lib/api";

const AuthContext = createContext(undefined);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  const applySession = useCallback(({ token, user: nextUser }) => {
    if (!nextUser || nextUser.role !== "super_admin") {
      tokenStore.clear();
      setUser(null);
      setAuthError("Superadmin credentials required. This console is strictly restricted to Super Admin.");
      return false;
    }
    tokenStore.set(token);
    setUser(nextUser);
    setAuthError("");
    return true;
  }, []);

  const refreshUser = useCallback(async () => {
    if (!tokenStore.get()) return null;
    try {
      const d = await api("/auth/me", { auth: true });
      if (d.user?.role !== "super_admin") {
        tokenStore.clear();
        setUser(null);
        setAuthError("Superadmin credentials required. Non-superadmin session cleared.");
        return null;
      }
      setUser(d.user);
      setAuthError("");
      return d.user;
    } catch {
      tokenStore.clear();
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setAuthError("");
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      authError,
      setAuthError,
      login: applySession,
      logout,
      refreshUser,
      isSuperAdmin: user?.role === "super_admin",
    }),
    [user, loading, authError, applySession, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
