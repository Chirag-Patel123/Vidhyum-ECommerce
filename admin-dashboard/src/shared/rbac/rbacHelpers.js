import { useEffect, useState } from 'react';

/**
 * Strip empty, null, or undefined query parameters before sending API requests.
 */
export function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined)
  );
}

/**
 * Unwrap DRF paginated responses ({ count, results }) or plain arrays uniformly.
 */
export function unwrapListResponse(data) {
  if (Array.isArray(data)) {
    return { items: data, count: data.length };
  }
  const items = Array.isArray(data?.results) ? data.results : [];
  const count = typeof data?.count === 'number' ? data.count : items.length;
  return { items, count };
}

/**
 * Extract a human-readable message and field-level error map from DRF error payloads.
 */
export function parseApiError(error, fallbackMessage = 'Something went wrong. Please try again.') {
  const payload = error?.response?.data;
  if (!payload) {
    return { message: error?.message || fallbackMessage, fieldErrors: {} };
  }
  if (typeof payload === 'string') {
    return { message: payload, fieldErrors: {} };
  }

  const fieldErrors = {};
  const sourceErrors = payload.errors && typeof payload.errors === 'object' ? payload.errors : payload;

  for (const [key, val] of Object.entries(sourceErrors)) {
    if (key === 'detail' || key === 'message' || key === 'non_field_errors') continue;
    if (Array.isArray(val) && val.length > 0) {
      fieldErrors[key] = String(val[0]);
    } else if (typeof val === 'string') {
      fieldErrors[key] = val;
    }
  }

  const nonField = Array.isArray(payload.non_field_errors) ? payload.non_field_errors[0] : null;
  const message =
    payload.detail ||
    payload.message ||
    nonField ||
    (Object.keys(fieldErrors).length > 0 ? 'Please review the highlighted fields.' : fallbackMessage);

  return { message, fieldErrors };
}

/**
 * Modernize theme-matched pill colors for standard and custom roles.
 */
const ROLE_CHIP_STYLES = {
  superadmin: { bg: '#FDEDE8', color: '#FA896B' },
  admin: { bg: '#ECF2FF', color: '#5D87FF' },
  'warehouse-manager': { bg: '#E6FFFA', color: '#0F9D84' },
  'sku-manager': { bg: '#FEF5E5', color: '#C78200' },
  materials: { bg: '#F3E8FF', color: '#7C3AED' },
  accountant: { bg: '#E8F7FF', color: '#23AFDB' },
  staff: { bg: '#E8F7FF', color: '#23AFDB' },
  buyer: { bg: '#F2F6FA', color: '#5A6A85' },
};

export function getRoleChipStyle(roleSlug = '') {
  const key = String(roleSlug).toLowerCase();
  return ROLE_CHIP_STYLES[key] || { bg: '#FEF5E5', color: '#C78200' };
}

/**
 * Modernize pill colors for audit log action types.
 */
export function getAuditActionStyle(action = '') {
  const normalized = String(action).toUpperCase();
  if (normalized.includes('DELETE') || normalized.includes('DEACTIVATE')) {
    return { bg: '#FDEDE8', color: '#FA896B' };
  }
  if (normalized.includes('CREATE') || normalized === 'REGISTER') {
    return { bg: '#E6FFFA', color: '#0F9D84' };
  }
  if (normalized.includes('ROLE') || normalized.includes('STATUS') || normalized.includes('PASSWORD')) {
    return { bg: '#FEF5E5', color: '#C78200' };
  }
  return { bg: '#ECF2FF', color: '#5D87FF' };
}

export function getInitials(name = '', fallback = '?') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback.slice(0, 1).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

/**
 * Debounce a rapidly changing value (e.g., search input) by delayMs.
 */
export function useDebouncedValue(value, delayMs = 350) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

/**
 * Countdown timer hook (in seconds) for OTP resend cooldowns.
 */
export function useCooldown(defaultSeconds = 30) {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const startCooldown = (seconds = defaultSeconds) => {
    setSecondsLeft(Math.max(0, Number(seconds) || defaultSeconds));
  };

  return {
    secondsLeft,
    isCoolingDown: secondsLeft > 0,
    startCooldown,
  };
}
