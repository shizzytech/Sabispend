import { createClient as createSupabaseAdminClient } from '@supabase/supabase-js';
import { createClient as createServerAnonClient } from '@/lib/supabase/server';

/**
 * Returns a server-only privileged Supabase client when `SUPABASE_SERVICE_ROLE_KEY` is configured
 * so sensitive tables (`guest_sessions`, `guest_recovery_credentials`, `member_verification_codes`,
 * `security_audit_logs`, `member_payout_accounts`, and Control Centre tables) can enforce strict
 * `anon`/`authenticated` RLS denial.
 *
 * Security invariant:
 * - Never executes in a browser bundle (`typeof window !== 'undefined'` throws immediately).
 * - Never acts as an authorization bypass: callers must independently verify `getPlatformAdminSession()`
 *   and role permissions before invoking privileged queries.
 */
export function createPrivilegedServerClient() {
  if (typeof window !== 'undefined') {
    throw new Error(
      'Security Violation: SUPABASE_SERVICE_ROLE_KEY / createPrivilegedServerClient() cannot run in client code.'
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (url && serviceRoleKey) {
    return createSupabaseAdminClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return createServerAnonClient();
}
