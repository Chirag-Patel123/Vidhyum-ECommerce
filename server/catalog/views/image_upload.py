from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from rbac.permissions import HasPermission


class ProductImageUploadView(APIView):
    """Upload a product image to both Buyer Storefront and Admin Console public/products/."""

    permission_classes = [HasPermission("sku.manage")]

    def post(self, request):
        upload = request.FILES.get("file") or request.FILES.get("image")
        if not upload:
            return Response({"detail": "No image file provided."}, status=status.HTTP_400_BAD_REQUEST)

        import re
        import uuid
        from pathlib import Path
        from django.conf import settings

        ext = Path(upload.name).suffix.lower()
        if ext not in {".png", ".jpg", ".jpeg", ".webp", ".svg"}:
            return Response(
                {"detail": "Unsupported file type. Use PNG, JPG, JPEG, WEBP, or SVG."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > 5 * 1024 * 1024:
            return Response(
                {"detail": "Image must be 5 MB or smaller."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(upload.name).stem).strip("-")[:40] or "product"
        filename = f"{stem}-{uuid.uuid4().hex[:6]}{ext}"

        repo_root = Path(settings.BASE_DIR).parent
        targets = [
            repo_root / "public" / "products" / filename,
            repo_root / "admin-dashboard" / "public" / "products" / filename,
        ]
        raw_bytes = upload.read()
        for target in targets:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw_bytes)

        return Response({"url": f"/products/{filename}", "filename": filename}, status=status.HTTP_201_CREATED)
