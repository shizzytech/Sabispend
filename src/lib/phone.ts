/**
 * Normalizes a user-entered phone number to E.164-style storage format (+234...).
 * Converts Nigerian 11-digit local numbers starting with '0' (e.g. 08012345678 -> +2348012345678),
 * strips accidental '+2340...' trunk zeros, and ensures international numbers carry a leading '+'.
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
  if (digits.length === 14 && digits.startsWith('2340')) {
    return `+234${digits.slice(4)}`;
  }
  if (digits.length === 10 && /^[789]/.test(digits)) {
    return `+234${digits}`;
  }
  return `+${digits}`;
}

/**
 * Generates canonical E.164 and legacy format variants for safe lookup against
 * guest records whose phone_hash may have been hashed before normalization.
 */
export function getPhoneFormatVariants(raw: string | null | undefined): {
  canonicalPhone: string | null;
  variants: string[];
} {
  const canonicalPhone = normalizePhoneForStorage(raw);
  const trimmed = (raw || '').trim();
  const variantSet = new Set<string>();

  if (trimmed) variantSet.add(trimmed);
  if (canonicalPhone) {
    variantSet.add(canonicalPhone);
    const digitsOnly = canonicalPhone.replace(/^\+/, '');
    variantSet.add(digitsOnly);
    if (digitsOnly.startsWith('234') && digitsOnly.length === 13) {
      variantSet.add(`0${digitsOnly.slice(3)}`);
      variantSet.add(digitsOnly.slice(3));
    }
  }

  return {
    canonicalPhone,
    variants: Array.from(variantSet),
  };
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
