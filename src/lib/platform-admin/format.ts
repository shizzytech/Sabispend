/**
 * Masks the middle portion of a phone number for safe operational display.
 */
export function maskPhoneNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (trimmed.length <= 6) return trimmed;
  const prefixLen = trimmed.startsWith('+') ? 4 : 3;
  const suffixLen = 4;
  if (trimmed.length <= prefixLen + suffixLen) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, prefixLen)}••••${trimmed.slice(-suffixLen)}`;
}

const ADMIN_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});

const ADMIN_DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  timeZone: 'UTC',
});

/**
 * Formats an ISO timestamp deterministically in UTC so SSR HTML matches client hydration across all locales/timezones.
 */
export function formatAdminDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${ADMIN_DATE_TIME_FORMATTER.format(date)} UTC`;
}

/**
 * Formats an ISO date deterministically in UTC so SSR HTML matches client hydration across all locales/timezones.
 */
export function formatAdminDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return ADMIN_DATE_FORMATTER.format(date);
}
