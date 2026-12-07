/**
 * Normalizes a user-entered phone number to E.164-style storage format (+234...).
 * Converts Nigerian 11-digit local numbers starting with '0' (e.g. 08012345678 -> +2348012345678).
 */
export function normalizePhoneForStorage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('0')) {
    return `+234${digits.slice(1)}`;
  }
  return `+${digits}`;
}

/**
 * Formats a phone number as digits-only suitable for https://wa.me/<number>.
 */
export function normalizePhoneForWhatsApp(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('0')) {
    return `234${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Builds a direct WhatsApp reminder URL for a specific member's phone number when available.
 */
export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const waPhone = normalizePhoneForWhatsApp(phone);
  const base = waPhone ? `https://wa.me/${waPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}
