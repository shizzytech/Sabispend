import crypto from 'crypto';
import { normalizePhoneForStorage } from '@/lib/phone';

const ENC_PREFIX = 'enc:v1:';

function getServerKeyMaterial(purposeSalt: string): Buffer {
  const configuredSecret =
    process.env.PAYOUT_ENCRYPTION_KEY ||
    process.env.ENCRYPTION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!configuredSecret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'PAYOUT_ENCRYPTION_KEY must be configured in production to encrypt and decrypt payout details.'
      );
    }
  }

  const seed =
    configuredSecret ||
    `${process.env.NEXT_PUBLIC_SUPABASE_URL || 'sabisend-local'}:${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dev-key'}:local-dev-payout`;

  return crypto.scryptSync(seed, purposeSalt, 32);
}

/**
 * Checks whether a stored string is encrypted using SabiSpend's AES-256-GCM envelope.
 */
export function isEncryptedPayoutValue(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/**
 * Encrypts sensitive payout fields (such as bank account numbers and holder names)
 * with AES-256-GCM before persisting them to Supabase.
 */
export function encryptPayoutValue(plaintext: string): string {
  const clean = (plaintext || '').trim();
  if (!clean) return '';
  if (clean.startsWith(ENC_PREFIX)) return clean;

  const key = getServerKeyMaterial('sabisend-payout-aes256gcm-v1');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a payout field only on authorized server-side paths.
 * Remains backward-compatible with legacy unencrypted values so existing rows keep working
 * until they are re-saved with encryption.
 */
export function decryptPayoutValue(stored: string | null | undefined): string {
  const clean = (stored || '').trim();
  if (!clean) return '';
  if (!clean.startsWith(ENC_PREFIX)) return clean;

  const payload = clean.slice(ENC_PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 3) {
    console.error('Malformed encrypted payout payload.');
    return '';
  }

  try {
    const [ivHex, tagHex, cipherHex] = parts;
    const key = getServerKeyMaterial('sabisend-payout-aes256gcm-v1');
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(tagHex, 'hex');
    const encrypted = Buffer.from(cipherHex, 'hex');

    if (iv.length !== 12 || authTag.length !== 16) {
      console.error('Invalid IV or auth tag length on encrypted payout payload.');
      return '';
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8').trim();
  } catch (error) {
    console.error('Failed to decrypt payout payload:', error);
    return '';
  }
}

/**
 * Masks an account number (plaintext or encrypted) so only the last 4 digits remain visible.
 */
export function maskServerAccountNumber(value: string | null | undefined): string {
  const plain = decryptPayoutValue(value).replace(/\s+/g, '');
  if (!plain) return '****';
  if (plain.length <= 4) return '****';
  return `${'*'.repeat(Math.max(6, plain.length - 4))}${plain.slice(-4)}`;
}

/**
 * Extracts the last 4 digits from a plaintext or encrypted account number.
 */
export function extractAccountLast4(value: string | null | undefined): string {
  const plain = decryptPayoutValue(value).replace(/\s+/g, '');
  if (plain.length < 4) return '';
  return plain.slice(-4);
}

/**
 * Generates a cryptographically random 6-digit one-time verification code.
 */
export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Computes an HMAC-SHA256 digest of a one-time code scoped to a user and purpose
 * so raw OTP codes are never stored in Supabase.
 */
export function hashOtpCode(userId: string, purpose: string, code: string): string {
  const key = getServerKeyMaterial('sabisend-otp-hmac-v1');
  return crypto
    .createHmac('sha256', key)
    .update(`${userId}:${purpose}:${code.trim()}`)
    .digest('hex');
}

/**
 * Performs constant-time verification of a submitted OTP code against its stored hash.
 */
export function verifyOtpCodeHash(
  userId: string,
  purpose: string,
  submittedCode: string,
  expectedHash: string
): boolean {
  const cleanCode = (submittedCode || '').replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(cleanCode) || !expectedHash) return false;
  const computed = Buffer.from(hashOtpCode(userId, purpose, cleanCode), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

/**
 * Checks whether a candidate phone string matches the member's stored phone_number or phone_hash.
 */
export function matchesRegisteredPhone(
  candidatePhone: string,
  storedPhoneNumber: string | null | undefined,
  storedPhoneHash: string | null | undefined
): boolean {
  const normalizedCandidate = normalizePhoneForStorage(candidatePhone);
  if (!normalizedCandidate) return false;

  if (storedPhoneNumber) {
    const normalizedStored = normalizePhoneForStorage(storedPhoneNumber) || storedPhoneNumber.trim();
    if (normalizedStored === normalizedCandidate) return true;
  }

  if (storedPhoneHash) {
    const candidateHashes = [
      crypto.createHash('sha256').update(normalizedCandidate).digest('hex'),
      crypto.createHash('sha256').update(candidatePhone.trim()).digest('hex'),
      crypto.createHash('sha256').update(normalizedCandidate.replace(/^\+/, '')).digest('hex'),
    ];
    if (candidateHashes.includes(storedPhoneHash)) return true;
  }

  return false;
}

export type PayoutVerificationStatus = 'Pending' | 'Verified' | 'Unverified';

export function normalizePayoutVerificationStatus(
  status: string | null | undefined
): PayoutVerificationStatus {
  const clean = (status || '').trim().toLowerCase();
  if (clean === 'verified') return 'Verified';
  if (clean === 'unverified') return 'Unverified';
  return 'Pending';
}

/**
 * Selects the single active payout account for a rotational cycle from a member's saved accounts.
 * Prefers explicit cycle assignment, then `is_active === true`, then most recently updated row.
 */
export function selectActivePayoutAccount<
  T extends {
    id?: string | null;
    is_active?: boolean | null;
    updated_at?: string | null;
    created_at?: string | null;
  },
>(rows: T[], cycleAccountId?: string | null): T | null {
  if (!rows || rows.length === 0) return null;
  if (cycleAccountId) {
    const matched = rows.find((r) => r.id && r.id === cycleAccountId);
    if (matched) return matched;
  }
  const active = rows.find((r) => r.is_active === true);
  if (active) return active;
  return [...rows].sort((a, b) => {
    const aTime = new Date(a.updated_at || a.created_at || 0).getTime();
    const bTime = new Date(b.updated_at || b.created_at || 0).getTime();
    return bTime - aTime;
  })[0];
}
