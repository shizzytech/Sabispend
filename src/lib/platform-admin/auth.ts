import { createClient } from '@/lib/supabase/server';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import type { User as AuthUser } from '@supabase/supabase-js';

export type PlatformAdminRole = 'super_admin' | 'support' | 'finance_ops' | 'auditor';

export interface PlatformAdminSession {
  authUser: AuthUser;
  appUserId: string | null;
  email: string;
  displayName: string;
  role: PlatformAdminRole;
  source: 'env_allowlist' | 'database';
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

/**
 * Checks whether the current Supabase Auth user is explicitly authorized as a SabiSpend
 * Platform Administrator.
 *
 * Security guarantee:
 * - Guest sessions are NEVER accepted.
 * - Group ownership (`groups.owner_id` / `group_members.role`) NEVER grants platform access.
 * - Fails closed unless matched against server-side env allowlists or `public.platform_admins`.
 */
export async function getPlatformAdminSession(): Promise<
  | { status: 'unauthenticated' }
  | { status: 'forbidden'; authUser: AuthUser; email: string }
  | { status: 'authorized'; admin: PlatformAdminSession }
> {
  const supabase = createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) {
    return { status: 'unauthenticated' };
  }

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

  // Priority 1: Check database `platform_admins` table (if migrated)
  const adminRecordRes = await db
    .from('platform_admins')
    .select('id, auth_user_id, email, display_name, role, is_active')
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
      role: PlatformAdminRole;
      is_active: boolean;
    };

    if (!row.is_active) {
      return { status: 'forbidden', authUser, email };
    }

    // Backfill auth_user_id on first verified match by email
    if (!row.auth_user_id) {
      await db
        .from('platform_admins')
        .update({ auth_user_id: authUser.id, updated_at: new Date().toISOString() })
        .eq('id', row.id);
    }

    return {
      status: 'authorized',
      admin: {
        authUser,
        appUserId: appUser?.id ?? null,
        email: row.email || email,
        displayName: row.display_name || displayName,
        role: row.role,
        source: 'database',
      },
    };
  }

  // Priority 2: Server-only environment allowlist bootstrap
  const matchesEnv =
    (email && allowedEmails.has(email)) ||
    allowedAuthIds.has(authUser.id.toLowerCase());

  if (matchesEnv) {
    return {
      status: 'authorized',
      admin: {
        authUser,
        appUserId: appUser?.id ?? null,
        email,
        displayName,
        role: 'super_admin',
        source: 'env_allowlist',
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
