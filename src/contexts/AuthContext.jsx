import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, tokenStore } from "@/lib/api";

const AuthContext = createContext(undefined);

const WORKSPACE_ROLES = new Set(["super_admin", "admin", "sku_manager", "staff", "accountant"]);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  const refreshUser = useCallback(async () => {
    if (!tokenStore.get()) return null;
    try {
      const d = await api("/auth/me", { auth: true });
      setUser(d.user);
      return d.user;
    } catch {
      tokenStore.clear();
      setUser(null);
      return null;
    }
  }, []);

  // Restore the session from the saved token
  useEffect(() => {
    if (!tokenStore.get()) return;
    let active = true;
    api("/auth/me", { auth: true })
      .then((d) => {
        if (active) setUser(d.user);
      })
      .catch(() => {
        tokenStore.clear();
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(({ token, user: u }) => {
    tokenStore.set(token);
    setUser(u);
  }, []);

  const updateUser = useCallback((u) => {
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  const permissions = useMemo(() => user?.permissions || [], [user]);

  const hasPermission = useCallback(
    (perm) => permissions.includes(perm),
    [permissions]
  );

  const hasAnyPermission = useCallback(
    (...perms) => perms.some((p) => permissions.includes(p)),
    [permissions]
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      logout,
      refreshUser,
      updateUser,
      permissions,
      hasPermission,
      hasAnyPermission,
      isSuperAdmin: user?.role === "super_admin",
      isAdmin: user?.role === "admin",
      isSkuManager: user?.role === "sku_manager",
      isStaff: user?.role === "staff",
      isAccountant: user?.role === "accountant",
      hasWorkspaceAccess: WORKSPACE_ROLES.has(user?.role),
    }),
    [user, loading, login, logout, refreshUser, updateUser, permissions, hasPermission, hasAnyPermission]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
