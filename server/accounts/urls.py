from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from .frappe_views import (
    FrappeCreateEventView,
    FrappeCreateIssueView,
    FrappeCreateTodoView,
    FrappeEmailView,
    FrappeEventDetailView,
    FrappeEventsView,
    FrappeFileUploadView,
    FrappeGoogleCalendarSyncView,
    FrappeIssuesView,
    FrappeTodosView,
    FrappeUserProfileView,
)
from .frappe_webhook import FrappeWebhookView
from .workspace_views import (
    InventoryWorkspaceView,
    MaterialsWorkspaceView,
    OrderRequestCreateView,
    OrderRequestStatusView,
    OrdersWorkspaceView,
    SkuCreateView,
    SkuDetailView,
    SkuWorkspaceView,
    SupplierCreateView,
)
from .otp_views import (
    AssignStaffWithOTPView,
    ForgotPasswordResetView,
    RegisterWithOTPView,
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
    RegisterView,
    UserRevokeSessionsView,
    UserSessionsView,
    UserViewSet,
)

router = DefaultRouter()
router.register("users", UserViewSet, basename="user")

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/otp/send/", SendOTPView.as_view(), name="auth-otp-send"),
    path("auth/otp/verify/", VerifyOTPView.as_view(), name="auth-otp-verify"),
    path("auth/register-otp/", RegisterWithOTPView.as_view(), name="auth-register-otp"),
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
    path("frappe/issues/", FrappeIssuesView.as_view(), name="frappe-issues"),
    path("frappe/issues/create/", FrappeCreateIssueView.as_view(), name="frappe-issue-create"),
    path("frappe/todos/", FrappeTodosView.as_view(), name="frappe-todos"),
    path("frappe/todos/create/", FrappeCreateTodoView.as_view(), name="frappe-todo-create"),
    path("frappe/send-email/", FrappeEmailView.as_view(), name="frappe-send-email"),
    path("frappe/upload-file/", FrappeFileUploadView.as_view(), name="frappe-upload-file"),
    path("frappe/profile/", FrappeUserProfileView.as_view(), name="frappe-profile-sync"),
    path("frappe/events/", FrappeEventsView.as_view(), name="frappe-events"),
    path("frappe/events/create/", FrappeCreateEventView.as_view(), name="frappe-event-create"),
    path("frappe/events/<str:event_name>/", FrappeEventDetailView.as_view(), name="frappe-event-detail"),
    path("frappe/calendar/sync-google/", FrappeGoogleCalendarSyncView.as_view(), name="frappe-calendar-sync-google"),
    path("frappe/webhook/", FrappeWebhookView.as_view(), name="frappe-webhook"),
    path("workspaces/inventory/", InventoryWorkspaceView.as_view(), name="workspace-inventory"),
    path("workspaces/skus/", SkuWorkspaceView.as_view(), name="workspace-skus"),
    path("workspaces/skus/create/", SkuCreateView.as_view(), name="workspace-sku-create"),
    path("workspaces/skus/<str:item_code>/", SkuDetailView.as_view(), name="workspace-sku-detail"),
    path("workspaces/materials/", MaterialsWorkspaceView.as_view(), name="workspace-materials"),
    path("workspaces/materials/suppliers/create/", SupplierCreateView.as_view(), name="workspace-supplier-create"),
    path("workspaces/orders/", OrdersWorkspaceView.as_view(), name="workspace-orders"),
    path("workspaces/orders/request/", OrderRequestCreateView.as_view(), name="workspace-order-request"),
    path("workspaces/orders/request/<str:issue_name>/status/", OrderRequestStatusView.as_view(), name="workspace-order-request-status"),
    path("", include(router.urls)),
]
