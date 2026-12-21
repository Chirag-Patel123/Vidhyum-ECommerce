from __future__ import annotations

from django.utils.text import slugify
from rest_framework import serializers

from .models import AuditLog, Permission, Role


class PermissionSerializer(serializers.ModelSerializer):
    """Serializer for RBAC Permission entries."""

    class Meta:
        model = Permission
        fields = ["id", "code", "name", "module", "description"]


class RoleSummarySerializer(serializers.ModelSerializer):
    """Compact role representation embedded inside user payloads."""

    class Meta:
        model = Role
        fields = ["id", "name", "slug"]


class RoleSerializer(serializers.ModelSerializer):
    """Full role representation with permission codes, details, and user count."""

    permissions = PermissionSerializer(many=True, read_only=True)
    permission_codes = serializers.SerializerMethodField()
    user_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Role
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "is_system",
            "permissions",
            "permission_codes",
            "user_count",
            "created_at",
            "updated_at",
        ]

    def get_permission_codes(self, obj: Role) -> list[str]:
        return [perm.code for perm in obj.permissions.all()]


class RoleWriteSerializer(serializers.ModelSerializer):
    """Create/update serializer for custom and system roles."""

    slug = serializers.SlugField(max_length=100, required=False, allow_blank=True)
    permission_codes = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        allow_empty=True,
        write_only=True,
    )

    class Meta:
        model = Role
        fields = ["name", "slug", "description", "permission_codes"]

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Role name cannot be blank.")
        qs = Role.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A role with this name already exists.")
        return cleaned

    def validate_slug(self, value: str) -> str:
        cleaned = slugify(value) if value else ""
        if self.instance is not None and self.instance.is_system and cleaned and cleaned != self.instance.slug:
            raise serializers.ValidationError("System role slugs cannot be renamed.")
        if cleaned:
            qs = Role.objects.filter(slug=cleaned)
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError("A role with this slug already exists.")
        return cleaned

    def validate_permission_codes(self, codes: list[str]) -> list[str]:
        unique_codes = list(dict.fromkeys(code.strip() for code in codes if code.strip()))
        existing = set(
            Permission.objects.filter(code__in=unique_codes).values_list("code", flat=True)
        )
        missing = [code for code in unique_codes if code not in existing]
        if missing:
            raise serializers.ValidationError(
                f"Unknown permission code(s): {', '.join(missing)}."
            )
        return unique_codes

    def validate(self, attrs: dict) -> dict:
        if self.instance is None:
            slug = attrs.get("slug") or slugify(attrs.get("name", ""))
            if not slug:
                raise serializers.ValidationError({"slug": "Could not derive a valid slug."})
            if Role.objects.filter(slug=slug).exists():
                raise serializers.ValidationError({"slug": "A role with this slug already exists."})
            attrs["slug"] = slug
        else:
            if "slug" in attrs:
                if self.instance.is_system and attrs["slug"] != self.instance.slug:
                    raise serializers.ValidationError(
                        {"slug": "System role slugs cannot be renamed."}
                    )
                if not attrs["slug"]:
                    attrs["slug"] = self.instance.slug
        return attrs

    def create(self, validated_data: dict) -> Role:
        permission_codes = validated_data.pop("permission_codes", [])
        role = Role.objects.create(is_system=False, **validated_data)
        if permission_codes:
            perms = Permission.objects.filter(code__in=permission_codes)
            role.permissions.set(perms)
        return role

    def update(self, instance: Role, validated_data: dict) -> Role:
        permission_codes = validated_data.pop("permission_codes", None)
        if instance.is_system:
            validated_data.pop("slug", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if permission_codes is not None:
            perms = Permission.objects.filter(code__in=permission_codes)
            instance.permissions.set(perms)
        return instance


class AuditActorSerializer(serializers.Serializer):
    """Lightweight actor info embedded in audit logs."""

    id = serializers.IntegerField()
    email = serializers.EmailField()
    full_name = serializers.CharField()


class AuditLogSerializer(serializers.ModelSerializer):
    """Read-only serializer for AuditLog entries."""

    actor = AuditActorSerializer(read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor",
            "action",
            "target_type",
            "target_id",
            "target_label",
            "details",
            "ip_address",
            "created_at",
        ]
