import { createClient as createSupabaseAdminClient } from '@supabase/supabase-js';
import { createClient as createServerAnonClient } from '@/lib/supabase/server';

/**
 * Returns a server-only privileged Supabase client when `SUPABASE_SERVICE_ROLE_KEY` is configured
 * so sensitive tables (`guest_sessions`, `guest_recovery_credentials`, `member_verification_codes`,
 * `security_audit_logs`, `member_payout_accounts`) can enforce strict `anon` RLS denial.
 * Falls back cleanly to the standard SSR client in local dev when `SUPABASE_SERVICE_ROLE_KEY` is unset.
 */
export function createPrivilegedServerClient() {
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
