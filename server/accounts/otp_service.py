from __future__ import annotations

import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.db.models import F
from django.utils import timezone

from .frappe_client import send_frappe_email
from .models import EmailOTP

logger = logging.getLogger(__name__)

OTP_EXPIRY_MINUTES = 10
OTP_MAX_ATTEMPTS = 5

PURPOSE_LABELS = {
    EmailOTP.PURPOSE_REGISTER: "Account Registration",
    EmailOTP.PURPOSE_FORGOT_PASSWORD: "Password Reset",
    EmailOTP.PURPOSE_STAFF_ASSIGN: "Staff Role Verification",
    EmailOTP.PURPOSE_LOGIN: "Sign In",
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
    """Return the matching unexpired, unused code. Wrong guesses are counted."""
    otp = (
        EmailOTP.objects.filter(
            email=email.strip().lower(),
            purpose=purpose,
            is_used=False,
            expires_at__gt=timezone.now(),
        )
        .order_by("-created_at")
        .first()
    )
    if not otp or otp.attempts >= OTP_MAX_ATTEMPTS:
        return None
    if not secrets.compare_digest(otp.code.encode(), code.strip().encode()):
        EmailOTP.objects.filter(pk=otp.pk).update(attempts=F("attempts") + 1)
        return None
    if require_verified and not otp.is_verified:
        return None
    return otp