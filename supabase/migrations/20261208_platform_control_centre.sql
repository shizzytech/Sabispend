-- SabiSpend Platform Control Centre (/platform-admin) Schema Migration
-- Run this in Supabase SQL Editor. Backend services access these tables via SUPABASE_SERVICE_ROLE_KEY.

CREATE TABLE IF NOT EXISTS public.platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  display_name text,
  role text NOT NULL DEFAULT 'support' CHECK (role IN ('super_admin', 'support', 'finance_ops', 'auditor')),
  is_active boolean NOT NULL DEFAULT true,
  granted_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text UNIQUE NOT NULL,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('account_recovery', 'contribution_dispute', 'payout_issue', 'invite_problem', 'general')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_on_user', 'resolved', 'closed')),
  subject text NOT NULL,
  description text,
  assigned_admin_email text,
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  description text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_auth_id uuid,
  admin_email text NOT NULL,
  admin_role text NOT NULL,
  action text NOT NULL,
  target_type text,
  target_id text,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_moderation_states (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'restricted', 'suspended')),
  duplicate_flagged boolean NOT NULL DEFAULT false,
  status_reason text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created
  ON public.support_tickets (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_created
  ON public.platform_admin_audit_logs (created_at DESC);

-- Seed initial operational configuration defaults
INSERT INTO public.platform_settings (key, value, description, updated_by)
VALUES
  ('guest_recovery_max_attempts', '{"value": 5, "window_minutes": 15}'::jsonb, 'Maximum failed recovery token attempts before temporary rate limit.', 'system_migration'),
  ('guest_session_ttl_days', '{"value": 90}'::jsonb, 'Default sliding lifetime in days for guest device sessions.', 'system_migration'),
  ('maintenance_mode', '{"enabled": false, "banner": ""}'::jsonb, 'Optional platform-wide maintenance notice banner.', 'system_migration'),
  ('payout_confirmation_sla_hours', '{"value": 24}'::jsonb, 'Operational alert threshold for unconfirmed payouts.', 'system_migration')
ON CONFLICT (key) DO NOTHING;

-- Lock down direct PostgREST access from anon and authenticated clients.
-- Platform Control Centre uses the server-side service role client after strict admin verification.
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_moderation_states ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.platform_admins FROM anon, authenticated;
REVOKE ALL ON TABLE public.support_tickets FROM anon, authenticated;
REVOKE ALL ON TABLE public.platform_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.platform_admin_audit_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_moderation_states FROM anon, authenticated;
