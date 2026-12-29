from __future__ import annotations

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .cms_views import CmsBannerAdminViewSet, CmsMediaUploadView, CmsSiteSettingsAdminView

router = DefaultRouter()
router.register("banners", CmsBannerAdminViewSet, basename="cms-banner")

urlpatterns = [
    path("site-settings/", CmsSiteSettingsAdminView.as_view(), name="cms-site-settings"),
    path("upload-media/", CmsMediaUploadView.as_view(), name="cms-upload-media"),
    path("", include(router.urls)),
]
