from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from .invites import InviteAcceptView, InviteView
from .local_workspace_views import (
    GoogleCalendarCallbackView,
    GoogleCalendarConnectView,
    LocalCalendarSyncView,
    LocalCreateEventView,
    LocalCreateIssueView,
    LocalCreateTodoView,
    LocalEmailView,
    LocalEventDetailView,
    LocalEventsView,
    LocalFileUploadView,
    LocalInventoryWorkspaceView,
    LocalIssuesView,
    LocalMaterialsWorkspaceView,
    LocalOrdersWorkspaceView,
    LocalProfileView,
    LocalSkuWorkspaceView,
    LocalSupplierCreateView,
    LocalTodosView,
)
from .otp_views import (
    AssignStaffWithOTPView,
    ForgotPasswordResetView,
    SendOTPView,
    VerifyOTPView,
)
from .views import (
    ChangePasswordView,
    DashboardStatsView,
    HealthCheckView,
    LoginView,
    LogoutView,
    MeView,
    MySessionsView,
    NotificationListView,
    NotificationMarkAllReadView,
    NotificationMarkReadView,
    UserRevokeSessionsView,
    UserSessionsView,
    UserViewSet,
)

router = DefaultRouter()
router.register("users", UserViewSet, basename="user")

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("auth/invite/", InviteAcceptView.as_view(), name="auth-invite"),
    path("users/invite/", InviteView.as_view(), name="users-invite"),
    path("auth/otp/send/", SendOTPView.as_view(), name="auth-otp-send"),
    path("auth/otp/verify/", VerifyOTPView.as_view(), name="auth-otp-verify"),
    path("auth/forgot-password/reset/", ForgotPasswordResetView.as_view(), name="auth-forgot-password-reset"),
    path("users/assign-staff-otp/", AssignStaffWithOTPView.as_view(), name="users-assign-staff-otp"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("auth/change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("auth/sessions/", MySessionsView.as_view(), name="auth-sessions"),
    path("users/<int:pk>/sessions/", UserSessionsView.as_view(), name="user-sessions"),
    path("users/<int:pk>/revoke-sessions/", UserRevokeSessionsView.as_view(), name="user-revoke-sessions"),
    path("dashboard/stats/", DashboardStatsView.as_view(), name="dashboard-stats"),
    path("notifications/", NotificationListView.as_view(), name="notifications-list"),
    path("notifications/<int:pk>/read/", NotificationMarkReadView.as_view(), name="notifications-mark-read"),
    path("notifications/mark-all-read/", NotificationMarkAllReadView.as_view(), name="notifications-mark-all-read"),
    # Standalone local endpoints
    path("workspace/issues/", LocalIssuesView.as_view(), name="local-issues"),
    path("workspace/issues/create/", LocalCreateIssueView.as_view(), name="local-issue-create"),
    path("workspace/todos/", LocalTodosView.as_view(), name="local-todos"),
    path("workspace/todos/create/", LocalCreateTodoView.as_view(), name="local-todo-create"),
    path("workspace/send-email/", LocalEmailView.as_view(), name="local-send-email"),
    path("workspace/upload-file/", LocalFileUploadView.as_view(), name="local-upload-file"),
    path("workspace/profile/", LocalProfileView.as_view(), name="local-profile-sync"),
    path("workspace/events/", LocalEventsView.as_view(), name="local-events"),
    path("workspace/events/create/", LocalCreateEventView.as_view(), name="local-event-create"),
    path("workspace/events/<str:event_name>/", LocalEventDetailView.as_view(), name="local-event-detail"),
    path("workspace/calendar/sync-google/", LocalCalendarSyncView.as_view(), name="local-calendar-sync-google"),
    path("google/connect/", GoogleCalendarConnectView.as_view(), name="google-calendar-connect"),
    path("google/callback/", GoogleCalendarCallbackView.as_view(), name="google-calendar-callback"),
    path("workspaces/inventory/", LocalInventoryWorkspaceView.as_view(), name="workspace-inventory"),
    path("workspaces/skus/", LocalSkuWorkspaceView.as_view(), name="workspace-skus"),
    path("workspaces/materials/", LocalMaterialsWorkspaceView.as_view(), name="workspace-materials"),
    path("workspaces/materials/suppliers/create/", LocalSupplierCreateView.as_view(), name="workspace-supplier-create"),
    path("workspaces/orders/", LocalOrdersWorkspaceView.as_view(), name="workspace-orders"),
    path("", include(router.urls)),
]
