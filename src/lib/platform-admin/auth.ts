import { createClient } from '@/lib/supabase/server';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import type { User as AuthUser } from '@supabase/supabase-js';
import {
  isValidPlatformAdminRole,
  type PlatformAdminRole,
} from '@/lib/platform-admin/rbac';

export type { PlatformAdminRole } from '@/lib/platform-admin/rbac';

export interface PlatformAdminSession {
  authUser: AuthUser;
  appUserId: string | null;
  email: string;
  displayName: string;
  role: PlatformAdminRole;
  source: 'env_allowlist' | 'database';
  aal: 'aal1' | 'aal2' | null;
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  requireMfa: boolean;
  sessionExpiresAt: string | null;
}

function parseCsvSet(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

function decodeJwtIssuedAtMs(accessToken: string | undefined, fallbackIso?: string): number | null {
  if (accessToken) {
    try {
      const parts = accessToken.split('.');
      if (parts.length >= 2) {
        const json = Buffer.from(parts[1], 'base64url').toString('utf8');
        const payload = JSON.parse(json) as { iat?: number };
        if (typeof payload.iat === 'number' && Number.isFinite(payload.iat)) {
          return payload.iat * 1000;
        }
      }
    } catch {
      // ignore malformed JWT payload and fall back to last_sign_in_at
    }
  }
  if (fallbackIso) {
    const ms = new Date(fallbackIso).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

/**
 * Checks whether the current Supabase Auth user is explicitly authorized as a SabiSpend
 * Platform Administrator.
 *
 * Security guarantees:
 * - Guest sessions are NEVER accepted.
 * - Group ownership (`groups.owner_id` / `group_members.role`) NEVER grants platform access.
 * - Enforces administrator session revocation timestamps, max session lifetime, and optional MFA requirement.
 * - Fails closed unless matched against `public.platform_admins` or server-only env allowlists.
 */
export async function getPlatformAdminSession(): Promise<
  | { status: 'unauthenticated' }
  | { status: 'forbidden'; authUser: AuthUser; email: string }
  | { status: 'session_expired'; authUser: AuthUser; email: string; reason: string }
  | {
      status: 'mfa_required';
      authUser: AuthUser;
      email: string;
      role: PlatformAdminRole;
      mfaEnrolled: boolean;
    }
  | { status: 'authorized'; admin: PlatformAdminSession }
> {
  const supabase = createClient();
  const [
    {
      data: { user: authUser },
    },
    {
      data: { session },
    },
  ] = await Promise.all([supabase.auth.getUser(), supabase.auth.getSession()]);

  if (!authUser) {
    return { status: 'unauthenticated' };
  }

  let aal: 'aal1' | 'aal2' | null = null;
  let mfaEnrolled = false;
  try {
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalData) {
      aal = (aalData.currentLevel as 'aal1' | 'aal2' | null) || null;
      mfaEnrolled =
        aalData.nextLevel === 'aal2' ||
        Boolean(authUser.factors?.some((f) => f.status === 'verified'));
    }
  } catch {
    mfaEnrolled = Boolean(authUser.factors?.some((f) => f.status === 'verified'));
  }

  const mfaVerified = aal === 'aal2';
  const sessionIssuedAtMs = decodeJwtIssuedAtMs(
    session?.access_token,
    authUser.last_sign_in_at
  );

  const email = (authUser.email || '').trim().toLowerCase();
  const allowedEmails = parseCsvSet(process.env.PLATFORM_ADMIN_EMAILS);
  const allowedAuthIds = parseCsvSet(process.env.PLATFORM_ADMIN_AUTH_IDS);

  const db = createPrivilegedServerClient();

  const { data: appUser } = await db
    .from('users')
    .select('id, display_name')
    .eq('auth_id', authUser.id)
    .maybeSingle();

  const displayName =
    appUser?.display_name ||
    (authUser.user_metadata?.full_name as string | undefined) ||
    authUser.email ||
    'Platform Admin';

  // Priority 1: Check database `platform_admins` table
  const adminRecordRes = await db
    .from('platform_admins')
    .select('*')
    .or(
      email
        ? `auth_user_id.eq.${authUser.id},email.eq.${email}`
        : `auth_user_id.eq.${authUser.id}`
    )
    .limit(1)
    .maybeSingle();

  if (!adminRecordRes.error && adminRecordRes.data) {
    const row = adminRecordRes.data as {
      id: string;
      auth_user_id: string | null;
      email: string;
      display_name: string | null;
      role: string;
      is_active: boolean;
      require_mfa?: boolean | null;
      max_session_hours?: number | null;
      session_revoked_after?: string | null;
    };

    if (!row.is_active || !isValidPlatformAdminRole(row.role)) {
      return { status: 'forbidden', authUser, email };
    }

    // Check explicit session revocation timestamp
    if (row.session_revoked_after && sessionIssuedAtMs) {
      const revokedMs = new Date(row.session_revoked_after).getTime();
      if (Number.isFinite(revokedMs) && sessionIssuedAtMs < revokedMs) {
        return {
          status: 'session_expired',
          authUser,
          email,
          reason:
            'Your administrator session was revoked by a Super Admin. Sign out and sign in again to establish a fresh session.',
        };
      }
    }

    // Check max admin session lifetime
    const maxHours = Math.max(1, Math.min(72, Number(row.max_session_hours || 12)));
    const sessionExpiresAt = sessionIssuedAtMs
      ? new Date(sessionIssuedAtMs + maxHours * 3600 * 1000).toISOString()
      : null;

    if (sessionIssuedAtMs && Date.now() - sessionIssuedAtMs > maxHours * 3600 * 1000) {
      return {
        status: 'session_expired',
        authUser,
        email,
        reason: `Administrator session exceeded the ${maxHours}-hour maximum lifetime. Re-authenticate via Supabase Auth to continue.`,
      };
    }

    const requireMfa = Boolean(row.require_mfa);
    if (requireMfa && !mfaVerified) {
      return {
        status: 'mfa_required',
        authUser,
        email,
        role: row.role,
        mfaEnrolled,
      };
    }

    // Backfill auth_user_id and telemetry best-effort (ignores if 20261209_admin_rbac_security.sql isn't applied yet)
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (!row.auth_user_id) updates.auth_user_id = authUser.id;
    if ('last_active_at' in row) updates.last_active_at = new Date().toISOString();
    if ('last_aal' in row && aal) updates.last_aal = aal;

    await db.from('platform_admins').update(updates).eq('id', row.id);

    return {
      status: 'authorized',
      admin: {
        authUser,
        appUserId: appUser?.id ?? null,
        email: row.email || email,
        displayName: row.display_name || displayName,
        role: row.role,
        source: 'database',
        aal,
        mfaEnrolled,
        mfaVerified,
        requireMfa,
        sessionExpiresAt,
      },
    };
  }

  // Priority 2: Server-only environment allowlist bootstrap
  const matchesEnv =
    (email && allowedEmails.has(email)) ||
    allowedAuthIds.has(authUser.id.toLowerCase());

  if (matchesEnv) {
    const maxHours = 12;
    const sessionExpiresAt = sessionIssuedAtMs
      ? new Date(sessionIssuedAtMs + maxHours * 3600 * 1000).toISOString()
      : null;
    if (sessionIssuedAtMs && Date.now() - sessionIssuedAtMs > maxHours * 3600 * 1000) {
      return {
        status: 'session_expired',
        authUser,
        email,
        reason:
          'Bootstrap administrator session exceeded the 12-hour maximum lifetime. Please sign in again.',
      };
    }

    return {
      status: 'authorized',
      admin: {
        authUser,
        appUserId: appUser?.id ?? null,
        email,
        displayName,
        role: 'super_admin',
        source: 'env_allowlist',
        aal,
        mfaEnrolled,
        mfaVerified,
        requireMfa: false,
        sessionExpiresAt,
      },
    };
  }

  return { status: 'forbidden', authUser, email };
}

export function isTableMissingError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    Boolean(error.message?.toLowerCase().includes('does not exist'))
  );
}

/**
 * Records an administrative action in `platform_admin_audit_logs` (best-effort if table not yet migrated).
 */
export async function recordPlatformAdminAuditLog(input: {
  admin: PlatformAdminSession;
  action: string;
  targetType?: string;
  targetId?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}) {
  const db = createPrivilegedServerClient();
  const { error } = await db.from('platform_admin_audit_logs').insert({
    admin_auth_id: input.admin.authUser.id,
    admin_email: input.admin.email,
    admin_role: input.admin.role,
    action: input.action,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    reason: input.reason ?? null,
    metadata: input.metadata ?? {},
  });

  if (error && !isTableMissingError(error)) {
    console.error('Error recording platform admin audit log:', error);
  }
}
