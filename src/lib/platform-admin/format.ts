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
