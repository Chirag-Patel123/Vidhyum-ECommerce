import { lazy, Suspense } from "react";
import { Box, CircularProgress } from "@mui/material";
import { Navigate, Route, Routes } from "react-router-dom";
import PermissionGuard from "@/features/auth/components/PermissionGuard";
import ProtectedRoute from "@/features/auth/components/ProtectedRoute";
import BlankLayout from "@/layouts/blank/BlankLayout";
import FullLayout from "@/layouts/full/FullLayout";
import ForgotPasswordPage from "@/features/auth/pages/ForgotPasswordPage";
import LoginPage from "@/features/auth/pages/LoginPage";
import AcceptInvitePage from "@/features/auth/pages/AcceptInvitePage";
import DashboardPage from "@/features/dashboard/pages/DashboardPage";
import UnauthorizedPage from "@/features/errors/pages/UnauthorizedPage";
import ProfilePage from "@/features/profile/pages/ProfilePage";

const UsersPage = lazy(() => import("@/features/users/pages/UsersPage"));
const RolesPage = lazy(() => import("@/features/roles/pages/RolesPage"));
const CmsBannersPage = lazy(() => import("@/features/cms/pages/CmsBannersPage"));
const CmsSiteContentPage = lazy(() => import("@/features/cms/pages/CmsSiteContentPage"));
const AuditLogsPage = lazy(() => import("@/features/audit/pages/AuditLogsPage"));
const CalendarPage = lazy(() => import("@/features/workspace-tools/pages/CalendarPage"));
const StockMovementsPage = lazy(() => import("@/features/workspaces/pages/StockMovementsPage"));
const StockReservationsPage = lazy(() => import("@/features/workspaces/pages/StockReservationsPage"));
const InventoryPage = lazy(() => import("@/features/workspaces/pages/InventoryPage"));
const MasterDataPage = lazy(() => import("@/features/catalog/pages/MasterDataPage"));
const AttributesPage = lazy(() => import("@/features/catalog/pages/AttributesPage"));
const UnifiedSkusPage = lazy(() => import("@/features/workspaces/pages/UnifiedSkusPage"));
const UnifiedOrdersPage = lazy(() => import("@/features/workspaces/pages/UnifiedOrdersPage"));
const ReturnsPage = lazy(() => import("@/features/workspaces/pages/ReturnsPage"));
const CouponsPage = lazy(() => import("@/features/workspaces/pages/CouponsPage"));
const FinancePage = lazy(() => import("@/features/finance/pages/FinancePage"));
const QuotesPage = lazy(() => import("@/features/quotes/pages/QuotesPage"));

function LazyPage({ children }) {
  return (
    <Suspense
      fallback={
        <Box
          sx={{
            minHeight: "40vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <CircularProgress color="primary" />
        </Box>
      }
    >
      {children}
    </Suspense>
  );
}

export default function Router() {
  return (
    <Routes>
      {/* Public / Blank Layout Routes */}
      <Route element={<BlankLayout />}>
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/invite" element={<AcceptInvitePage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/403" element={<UnauthorizedPage />} />
      </Route>

      {/* Protected / Modernize Full Layout Routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<FullLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route
            path="/calendar"
            element={
              <LazyPage>
                <CalendarPage />
              </LazyPage>
            }
          />
          <Route path="/profile" element={<ProfilePage />} />
          <Route element={<PermissionGuard requiredPermission="cms.view" />}>
            <Route
              path="/cms/banners"
              element={
                <LazyPage>
                  <CmsBannersPage />
                </LazyPage>
              }
            />
            <Route
              path="/cms/site-content"
              element={
                <LazyPage>
                  <CmsSiteContentPage />
                </LazyPage>
              }
            />
          </Route>

          {/* Person 3 RBAC Feature Routes */}
          <Route element={<PermissionGuard requiredPermission="users.view" />}>
            <Route path="/users" element={<Navigate to="/users/staff" replace />} />
            <Route
              path="/users/staff"
              element={
                <LazyPage>
                  <UsersPage mode="staff" />
                </LazyPage>
              }
            />
            <Route
              path="/users/buyers"
              element={
                <LazyPage>
                  <UsersPage mode="buyers" />
                </LazyPage>
              }
            />
          </Route>
          <Route element={<PermissionGuard requiredPermission="roles.view" />}>
            <Route
              path="/roles"
              element={
                <LazyPage>
                  <RolesPage />
                </LazyPage>
              }
            />
          </Route>
          <Route element={<PermissionGuard requiredPermission="audit.view" requiredRole="superadmin" />}>
            <Route
              path="/audit-logs"
              element={
                <LazyPage>
                  <AuditLogsPage />
                </LazyPage>
              }
            />
          </Route>

          {/* Role-Specific Operational Workspaces */}
          <Route element={<PermissionGuard requiredPermission="inventory.view" />}>
            <Route path="/stock-reservations" element={<LazyPage><StockReservationsPage /></LazyPage>} />
            <Route path="/stock-movements" element={<LazyPage><StockMovementsPage /></LazyPage>} />
            <Route
              path="/inventory"
              element={
                <LazyPage>
                  <InventoryPage />
                </LazyPage>
              }
            />
          </Route>
          <Route element={<PermissionGuard requiredPermission="sku.view" />}>
            <Route
              path="/skus"
              element={
                <LazyPage>
                  <UnifiedSkusPage />
                </LazyPage>
              }
            />
            <Route
              path="/master-data"
              element={
                <LazyPage>
                  <MasterDataPage />
                </LazyPage>
              }
            />
            <Route
              path="/attributes"
              element={
                <LazyPage>
                  <AttributesPage />
                </LazyPage>
              }
            />
            <Route path="/catalog" element={<Navigate to="/skus" replace />} />
          </Route>
          <Route element={<PermissionGuard requiredPermission="orders.view" />}>
            <Route
              path="/orders"
              element={
                <LazyPage>
                  <UnifiedOrdersPage />
                </LazyPage>
              }
            />
            <Route path="/vidhyum-orders" element={<Navigate to="/orders" replace />} />
            <Route path="/returns" element={<LazyPage><ReturnsPage /></LazyPage>} />
            <Route path="/coupons" element={<LazyPage><CouponsPage /></LazyPage>} />
          </Route>
          <Route element={<PermissionGuard requiredPermission="finance.view" />}>
            <Route
              path="/finance"
              element={
                <LazyPage>
                  <FinancePage />
                </LazyPage>
              }
            />
          </Route>
          <Route element={<PermissionGuard requiredPermission="orders.manage" />}>
            <Route
              path="/quotes"
              element={
                <LazyPage>
                  <QuotesPage />
                </LazyPage>
              }
            />
          </Route>
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}