"""Standalone Django email helper (replaces legacy Frappe email calls)."""
from __future__ import annotations

import logging

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def send_email(to_email: str, subject: str, message: str) -> tuple[bool, str | None]:
    """Send an outgoing email via Django's configured email backend (SMTP or console)."""
    if not to_email:
        return False, "Recipient email is required."
    try:
        send_mail(
            subject=subject,
            message=message,
            from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@vidhyum.local"),
            recipient_list=[to_email],
            html_message=message,
            fail_silently=False,
        )
        return True, None
    except Exception as exc:
        logger.warning("Email send error: %s", exc)
        return False, str(exc)
