import crypto from 'crypto';
import type { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPhoneFormatVariants } from '@/lib/phone';

export const GUEST_SESSION_COOKIE_NAME = 'guest_session';
export const LEGACY_GUEST_USER_COOKIE_NAME = 'user_id';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180; // 180 days

export type CanonicalUserProfile = {
  id: string;
  auth_id?: string | null;
  display_name: string | null;
  phone_hash: string;
  phone_number: string | null;
  avatar_url: string | null;
  phone_verified?: boolean | null;
};

export function hashPhoneVariant(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hashGuestSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(`sabisend-session-v1:${rawToken}`).digest('hex');
}

/**
 * Computes canonical E.164 storage phone, its canonical SHA-256 hash,
 * and candidate legacy hashes so existing guest accounts are safely matched
 * regardless of formatting differences (e.g. 0803... vs +234803... vs 234803...).
 */
export function computePhoneLookupHashes(rawPhone: string): {
  canonicalPhone: string;
  canonicalHash: string;
  candidateHashes: string[];
} | null {
  const { canonicalPhone, variants } = getPhoneFormatVariants(rawPhone);
  if (!canonicalPhone) return null;

  const candidateHashes = Array.from(new Set(variants.map((v) => hashPhoneVariant(v))));
  return {
    canonicalPhone,
    canonicalHash: hashPhoneVariant(canonicalPhone),
    candidateHashes,
  };
}

/**
 * Finds an existing permanent `public.users` record by normalized phone number or legacy phone hashes.
 * When a legacy unnormalized record is matched, safely migrates its `phone_hash` and `phone_number`
 * to the canonical format if doing so will not collide with another row.
 */
export async function findExistingUserByPhone(
  supabase: SupabaseClient,
  rawPhone: string
): Promise<CanonicalUserProfile | null> {
  const lookup = computePhoneLookupHashes(rawPhone);
  if (!lookup) return null;

  const { data: matchedRows, error } = await supabase
    .from('users')
    .select('id, auth_id, display_name, phone_hash, phone_number, avatar_url')
    .or(
      `phone_number.eq.${lookup.canonicalPhone},phone_hash.in.(${lookup.candidateHashes.join(',')})`
    )
    .order('created_at', { ascending: true })
    .limit(5);

  if (error || !matchedRows || matchedRows.length === 0) {
    // Fallback query in case phone_number column check fails in older schemas
    const { data: byHashRows } = await supabase
      .from('users')
      .select('id, auth_id, display_name, phone_hash, phone_number, avatar_url')
      .in('phone_hash', lookup.candidateHashes)
      .order('created_at', { ascending: true })
      .limit(5);

    if (!byHashRows || byHashRows.length === 0) return null;
    const chosen =
      (byHashRows.find((r) => Boolean(r.auth_id)) as CanonicalUserProfile | undefined) ||
      (byHashRows[0] as CanonicalUserProfile);
    await normalizeMatchedUserPhoneRecord(supabase, chosen, lookup.canonicalPhone, lookup.canonicalHash);
    return {
      ...chosen,
      phone_number: chosen.phone_number || lookup.canonicalPhone,
    };
  }

  const typedRows = matchedRows as CanonicalUserProfile[];
  // Prefer a linked auth account or an already-canonical row if duplicate legacy rows existed
  const preferred =
    typedRows.find((r) => Boolean(r.auth_id)) ||
    typedRows.find((r) => r.phone_hash === lookup.canonicalHash) ||
    typedRows[0];

  await normalizeMatchedUserPhoneRecord(
    supabase,
    preferred,
    lookup.canonicalPhone,
    lookup.canonicalHash
  );

  return {
    ...preferred,
    phone_number: preferred.phone_number || lookup.canonicalPhone,
  };
}

async function normalizeMatchedUserPhoneRecord(
  supabase: SupabaseClient,
  user: CanonicalUserProfile,
  canonicalPhone: string,
  canonicalHash: string
) {
  const needsPhoneUpdate = !user.phone_number;
  const needsHashMigration = user.phone_hash !== canonicalHash;
  if (!needsPhoneUpdate && !needsHashMigration) return;

  if (needsHashMigration) {
    // Ensure another row doesn't already own canonicalHash before updating phone_hash
    const { data: existingCanonical } = await supabase
      .from('users')
      .select('id')
      .eq('phone_hash', canonicalHash)
      .neq('id', user.id)
      .maybeSingle();

    await supabase
      .from('users')
      .update({
        ...(needsPhoneUpdate ? { phone_number: canonicalPhone } : {}),
        ...(!existingCanonical ? { phone_hash: canonicalHash } : {}),
      })
      .eq('id', user.id);
    return;
  }

  await supabase
    .from('users')
    .update({ phone_number: canonicalPhone })
    .eq('id', user.id);
}

export type GuestRecoverySource =
  | 'invite'
  | 'recovery_link'
  | 'phone_otp'
  | 'legacy_migrated'
  | 'legacy_cookie';

export type GuestSessionContext = {
  user: CanonicalUserProfile;
  sessionId: string | null;
  recoverySource: GuestRecoverySource;
  isRecoveredSession: boolean;
};

/**
 * Issues a new server-managed device session linked to a permanent `public.users.id`.
 * Replaces legacy raw `user_id` cookies when `public.guest_sessions` is provisioned.
 */
export async function createGuestDeviceSession(
  supabase: SupabaseClient,
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  userId: string,
  options?: {
    deviceLabel?: string;
    recoverySource?: 'invite' | 'recovery_link' | 'phone_otp' | 'legacy_migrated';
  }
): Promise<{ sessionId: string | null }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashGuestSessionToken(rawToken);
  const nowISO = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const recoverySource = options?.recoverySource || 'invite';

  let { data: insertedSession, error } = await supabase
    .from('guest_sessions')
    .insert({
      user_id: userId,
      session_token_hash: tokenHash,
      device_label: options?.deviceLabel?.slice(0, 120) || null,
      recovery_source: recoverySource,
      last_seen_at: nowISO,
      expires_at: expiresAt,
    })
    .select('id')
    .maybeSingle();

  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    const retry = await supabase
      .from('guest_sessions')
      .insert({
        user_id: userId,
        session_token_hash: tokenHash,
        device_label: options?.deviceLabel?.slice(0, 120) || null,
        last_seen_at: nowISO,
        expires_at: expiresAt,
      })
      .select('id')
      .maybeSingle();
    error = retry.error;
    insertedSession = retry.data;
  }

  if (!error) {
    try {
      cookieStore.set(GUEST_SESSION_COOKIE_NAME, rawToken, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: SESSION_TTL_SECONDS,
      });
      // Replace raw user_id cookie now that a server-managed guest session is active
      cookieStore.delete(LEGACY_GUEST_USER_COOKIE_NAME);
    } catch {
      // Ignored if called during a read-only Server Component render
    }
    return { sessionId: insertedSession?.id || null };
  }

  if (error.code !== '42P01' && error.code !== 'PGRST205') {
    console.warn('Could not persist guest_sessions record:', error);
  }

  // Fallback ONLY when guest_sessions table has not been migrated yet
  try {
    cookieStore.set(LEGACY_GUEST_USER_COOKIE_NAME, userId, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS,
    });
  } catch {
    // Ignored in read-only Server Component context
  }
  return { sessionId: null };
}

/**
 * Resolves a guest's permanent profile AND session context (including whether
 * this session was opened via a saved recovery link).
 * Auto-migrates legacy `user_id` cookies into `guest_sessions` when invoked in a mutable context.
 */
export async function resolveGuestSessionContext(
  supabase: SupabaseClient,
  cookieStore: Awaited<ReturnType<typeof cookies>>
): Promise<GuestSessionContext | null> {
  const rawSessionToken = cookieStore.get(GUEST_SESSION_COOKIE_NAME)?.value;
  if (rawSessionToken) {
    const tokenHash = hashGuestSessionToken(rawSessionToken);
    let sessRes = await supabase
      .from('guest_sessions')
      .select('id, user_id, recovery_source, expires_at, revoked_at')
      .eq('session_token_hash', tokenHash)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (sessRes.error && (sessRes.error.code === '42703' || sessRes.error.code === 'PGRST204')) {
      const baseRes = await supabase
        .from('guest_sessions')
        .select('id, user_id, expires_at, revoked_at')
        .eq('session_token_hash', tokenHash)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      sessRes = {
        ...baseRes,
        data: baseRes.data ? { ...baseRes.data, recovery_source: 'invite' } : null,
      } as typeof sessRes;
    }

    if (!sessRes.error && sessRes.data?.user_id) {
      const { data: user } = await supabase
        .from('users')
        .select('id, auth_id, display_name, phone_hash, phone_number, avatar_url')
        .eq('id', sessRes.data.user_id)
        .maybeSingle();

      if (user) {
        if (user.auth_id) {
          return null;
        }
        void supabase
          .from('guest_sessions')
          .update({ last_seen_at: new Date().toISOString() })
          .eq('id', sessRes.data.id);

        const source = ((sessRes.data as { recovery_source?: string | null }).recovery_source ||
          'invite') as GuestRecoverySource;
        return {
          user: user as CanonicalUserProfile,
          sessionId: sessRes.data.id,
          recoverySource: source,
          isRecoveredSession: source === 'recovery_link',
        };
      }
    }
  }

  const legacyUserId = cookieStore.get(LEGACY_GUEST_USER_COOKIE_NAME)?.value;
  if (legacyUserId) {
    const { data: user } = await supabase
      .from('users')
      .select('id, auth_id, display_name, phone_hash, phone_number, avatar_url')
      .eq('id', legacyUserId)
      .maybeSingle();

    if (user) {
      // Do not allow guest cookie fallback to impersonate an already Supabase-Auth-linked account
      if (user.auth_id) {
        return null;
      }
      // Best-effort auto-upgrade from legacy raw user_id cookie to server-managed guest_sessions
      const migrated = await createGuestDeviceSession(supabase, cookieStore, user.id, {
        recoverySource: 'legacy_migrated',
      });
      return {
        user: user as CanonicalUserProfile,
        sessionId: migrated.sessionId,
        recoverySource: migrated.sessionId ? 'legacy_migrated' : 'legacy_cookie',
        isRecoveredSession: false,
      };
    }
  }

  return null;
}

export async function resolveGuestFromSessionCookies(
  supabase: SupabaseClient,
  cookieStore: Awaited<ReturnType<typeof cookies>>
): Promise<CanonicalUserProfile | null> {
  const ctx = await resolveGuestSessionContext(supabase, cookieStore);
  return ctx?.user || null;
}

/**
 * Revokes every other active server-managed guest session for `userId`
 * while keeping the current device's session intact.
 */
export async function revokeAllOtherGuestSessions(
  supabase: SupabaseClient,
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  userId: string
): Promise<number> {
  const rawSessionToken = cookieStore.get(GUEST_SESSION_COOKIE_NAME)?.value;
  const nowISO = new Date().toISOString();

  let query = supabase
    .from('guest_sessions')
    .update({ revoked_at: nowISO })
    .eq('user_id', userId)
    .is('revoked_at', null);

  if (rawSessionToken) {
    query = query.neq('session_token_hash', hashGuestSessionToken(rawSessionToken));
  }

  const { data, error } = await query.select('id');
  if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
    console.warn('Could not revoke other guest sessions:', error);
  }
  return Array.isArray(data) ? data.length : 0;
}

/**
 * Revokes the current device's guest session cookies without deleting the permanent user record.
 */
export async function revokeCurrentGuestSession(
  supabase: SupabaseClient,
  cookieStore: Awaited<ReturnType<typeof cookies>>
) {
  const rawSessionToken = cookieStore.get(GUEST_SESSION_COOKIE_NAME)?.value;
  if (rawSessionToken) {
    const tokenHash = hashGuestSessionToken(rawSessionToken);
    await supabase
      .from('guest_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('session_token_hash', tokenHash)
      .is('revoked_at', null);
  }
  cookieStore.delete(GUEST_SESSION_COOKIE_NAME);
  cookieStore.delete(LEGACY_GUEST_USER_COOKIE_NAME);
}

const RECOVERY_RL_COOKIE = 'sabisend_recovery_rl';
const RECOVERY_RL_WINDOW_MS = 15 * 60 * 1000;
const RECOVERY_RL_MAX_FAILURES = 5;

function getRecoveryHmacKey(purposeSalt: string): Buffer {
  const configured =
    process.env.PAYOUT_ENCRYPTION_KEY ||
    process.env.ENCRYPTION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configured && process.env.NODE_ENV === 'production') {
    throw new Error('PAYOUT_ENCRYPTION_KEY must be configured in production for recovery key security.');
  }
  const seed =
    configured ||
    `${process.env.NEXT_PUBLIC_SUPABASE_URL || 'sabisend-local'}:${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dev-key'}:recovery-v1`;
  return crypto.scryptSync(seed, purposeSalt, 32);
}

/**
 * Generates a 256-bit cryptographically random URL-safe recovery secret.
 */
export function generateRecoverySecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Computes an HMAC-SHA256 digest of a guest recovery secret so plaintext keys are never persisted.
 */
export function hashRecoveryKey(rawKey: string): string {
  const key = getRecoveryHmacKey('sabisend-guest-recovery-key-v1');
  return crypto.createHmac('sha256', key).update(rawKey.trim()).digest('hex');
}

/**
 * Extracts and validates the recovery token from either a full `/recover/<token>` URL or raw key.
 */
export function extractRecoveryTokenFromInput(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (trimmed.includes('/recover/')) {
    const afterRecover = trimmed.split('/recover/').pop() || '';
    candidate = afterRecover.split(/[?#/\s]/)[0] || '';
  }

  if (!/^[A-Za-z0-9_-]{24,128}$/.test(candidate)) {
    return null;
  }
  return candidate;
}

function readRecoveryRateCookie(cookieStore: Awaited<ReturnType<typeof cookies>>): {
  failures: number;
  windowStart: number;
} {
  const raw = cookieStore.get(RECOVERY_RL_COOKIE)?.value;
  if (!raw) return { failures: 0, windowStart: Date.now() };
  const parts = raw.split('.');
  if (parts.length !== 2) return { failures: 0, windowStart: Date.now() };
  const [payloadB64, sigHex] = parts;
  try {
    const key = getRecoveryHmacKey('sabisend-recovery-ratelimit-v1');
    const expectedSig = crypto.createHmac('sha256', key).update(payloadB64).digest('hex');
    const actualBuf = Buffer.from(sigHex, 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return { failures: 0, windowStart: Date.now() };
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      failures?: number;
      windowStart?: number;
    };
    const windowStart = Number(decoded.windowStart || 0);
    if (!windowStart || Date.now() - windowStart > RECOVERY_RL_WINDOW_MS) {
      return { failures: 0, windowStart: Date.now() };
    }
    return { failures: Number(decoded.failures || 0), windowStart };
  } catch {
    return { failures: 0, windowStart: Date.now() };
  }
}

function writeRecoveryRateCookie(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  failures: number,
  windowStart: number
) {
  const payloadB64 = Buffer.from(JSON.stringify({ failures, windowStart }), 'utf8').toString(
    'base64url'
  );
  const key = getRecoveryHmacKey('sabisend-recovery-ratelimit-v1');
  const sigHex = crypto.createHmac('sha256', key).update(payloadB64).digest('hex');
  cookieStore.set(RECOVERY_RL_COOKIE, `${payloadB64}.${sigHex}`, {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: Math.ceil(RECOVERY_RL_WINDOW_MS / 1000),
  });
}

export function isRecoveryRateLimited(
  cookieStore: Awaited<ReturnType<typeof cookies>>
): { limited: boolean; remainingMinutes: number } {
  const state = readRecoveryRateCookie(cookieStore);
  if (state.failures >= RECOVERY_RL_MAX_FAILURES) {
    const msLeft = Math.max(0, RECOVERY_RL_WINDOW_MS - (Date.now() - state.windowStart));
    return { limited: true, remainingMinutes: Math.max(1, Math.ceil(msLeft / 60000)) };
  }
  return { limited: false, remainingMinutes: 0 };
}

export function recordFailedRecoveryAttempt(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  const state = readRecoveryRateCookie(cookieStore);
  writeRecoveryRateCookie(cookieStore, state.failures + 1, state.windowStart);
}

export function clearRecoveryAttempts(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  cookieStore.delete(RECOVERY_RL_COOKIE);
}

export type SecurityAuditEventType =
  | 'recovery_credential_generated'
  | 'recovery_credential_replaced'
  | 'recovery_credential_revoked'
  | 'recovery_link_redeemed'
  | 'recovery_link_failed'
  | 'guest_otp_recovery_redeemed'
  | 'other_sessions_revoked'
  | 'phone_number_changed'
  | 'auth_account_linked'
  | 'payout_account_updated'
  | 'payout_account_revealed';

/**
 * Records a security audit event in `public.security_audit_logs`.
 * Never pass raw tokens, secrets, or unmasked bank account numbers in `metadata`.
 */
export async function logSecurityAuditEvent(
  supabase: SupabaseClient,
  params: {
    userId: string;
    actorUserId?: string | null;
    eventType: SecurityAuditEventType;
    sessionId?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
  }
) {
  const { error } = await supabase.from('security_audit_logs').insert({
    user_id: params.userId,
    actor_user_id: params.actorUserId || params.userId,
    event_type: params.eventType,
    session_id: params.sessionId || null,
    metadata: params.metadata || {},
  });

  if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
    console.warn('Could not record security_audit_logs entry:', error);
  }
}
