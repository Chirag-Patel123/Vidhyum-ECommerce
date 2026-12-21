import { Box, CircularProgress } from "@mui/material";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";

export default function PermissionGuard({ requiredPermission, requiredRole, children }) {
  const { hasPermission, hasRole, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: "50vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <CircularProgress color="primary" />
      </Box>
    );
  }

  const missingPermission = requiredPermission && !hasPermission(requiredPermission);
  const missingRole = requiredRole && !hasRole(requiredRole);

  if (missingPermission || missingRole) {
    return (
      <Navigate
        to="/403"
        state={{ from: location.pathname, requiredPermission, requiredRole }}
        replace
      />
    );
  }

  return children || <Outlet />;
}
