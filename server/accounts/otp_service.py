from __future__ import annotations

import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .frappe_client import send_frappe_email
from .models import EmailOTP

logger = logging.getLogger(__name__)

OTP_EXPIRY_MINUTES = 10

PURPOSE_LABELS = {
    EmailOTP.PURPOSE_REGISTER: "Account Registration",
    EmailOTP.PURPOSE_FORGOT_PASSWORD: "Password Reset",
    EmailOTP.PURPOSE_STAFF_ASSIGN: "Staff Role Verification",
}


def generate_and_send_otp(email: str, purpose: str) -> tuple[EmailOTP, bool, str | None]:
    """Create a 6-digit OTP, invalidate prior unused codes, and email it via Frappe."""
    normalized_email = email.strip().lower()
    EmailOTP.objects.filter(
        email=normalized_email,
        purpose=purpose,
        is_used=False,
    ).update(is_used=True)

    code = f"{secrets.randbelow(900000) + 100000}"
    otp = EmailOTP.objects.create(
        email=normalized_email,
        purpose=purpose,
        code=code,
        expires_at=timezone.now() + timedelta(minutes=OTP_EXPIRY_MINUTES),
    )

    label = PURPOSE_LABELS.get(purpose, "Verification")
    subject = f"Your {label} OTP Code"
    message = (
        f"<p>Your one-time verification code for <strong>{label}</strong> is:</p>"
        f"<h2 style='letter-spacing:4px;'>{code}</h2>"
        f"<p>This code expires in {OTP_EXPIRY_MINUTES} minutes.</p>"
    )

    sent, error_detail = send_frappe_email(normalized_email, subject, message)
    if not sent and settings.DEBUG:
        logger.warning("DEBUG OTP fallback for %s (%s): %s", normalized_email, purpose, code)
    return otp, sent, error_detail


def get_valid_otp(
    email: str,
    purpose: str,
    code: str,
    require_verified: bool = False,
) -> EmailOTP | None:
    """Return a matching unexpired, unused EmailOTP if valid."""
    qs = EmailOTP.objects.filter(
        email=email.strip().lower(),
        purpose=purpose,
        code=code.strip(),
        is_used=False,
        expires_at__gt=timezone.now(),
    )
    if require_verified:
        qs = qs.filter(is_verified=True)
    return qs.first()
