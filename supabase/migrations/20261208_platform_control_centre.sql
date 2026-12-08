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
  category text NOT NULL DEFAULT 'general',
  subcategory text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'new',
  subject text NOT NULL,
  description text,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  assigned_admin_email text,
  resolution_summary text,
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS subcategory text;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS resolution_summary text;

ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_category_check;
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_status_check;

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_type text NOT NULL DEFAULT 'admin' CHECK (author_type IN ('admin', 'member', 'system')),
  author_email text,
  author_name text,
  visibility text NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal', 'member_visible')),
  message text NOT NULL,
  attachment_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.identity_reconciliation_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number text UNIQUE NOT NULL,
  primary_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  secondary_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  case_type text NOT NULL CHECK (case_type IN ('recovery_assistance', 'duplicate_investigation', 'controlled_linking', 'ownership_escalation')),
  status text NOT NULL DEFAULT 'investigating' CHECK (status IN ('investigating', 'ownership_verified', 'pending_approval', 'approved', 'rejected', 'resolved')),
  reconciliation_checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL,
  requested_by_email text NOT NULL,
  approved_by_email text,
  approved_at timestamptz,
  approval_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dispute_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number text UNIQUE NOT NULL,
  default_id uuid REFERENCES public.rotational_defaults(id) ON DELETE SET NULL,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  cycle_id uuid,
  round_id uuid,
  contribution_id uuid,
  dispute_type text NOT NULL DEFAULT 'default_dispute' CHECK (dispute_type IN ('default_dispute', 'missing_payment', 'payout_dispute', 'admin_conduct', 'other')),
  amount_outstanding numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'under_review' CHECK (status IN ('under_review', 'overdue', 'awaiting_info', 'partially_resolved', 'escalated', 'resolved')),
  member_explanation text,
  resolution_summary text,
  restricted_operations jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.dispute_timeline_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_case_id uuid REFERENCES public.dispute_cases(id) ON DELETE CASCADE,
  default_id uuid REFERENCES public.rotational_defaults(id) ON DELETE CASCADE,
  entry_type text NOT NULL CHECK (entry_type IN ('open_investigation', 'request_info', 'member_explanation', 'admin_action', 'escalate', 'documented_resolution', 'operation_restriction')),
  actor_email text NOT NULL,
  actor_role text NOT NULL,
  notes text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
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

CREATE TABLE IF NOT EXISTS public.group_moderation_states (
  group_id uuid PRIMARY KEY REFERENCES public.groups(id) ON DELETE CASCADE,
  group_status text NOT NULL DEFAULT 'active' CHECK (group_status IN ('active', 'suspended', 'archived', 'restricted')),
  suspicious_activity_flagged boolean NOT NULL DEFAULT false,
  restricted_operations jsonb NOT NULL DEFAULT '[]'::jsonb,
  status_reason text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('rotational_contribution', 'savings_contribution', 'rotational_payment_claim', 'rotational_payout')),
  target_id uuid NOT NULL,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('correction', 'reversal', 'dispute_hold', 'reconciliation_note')),
  amount_delta numeric NOT NULL DEFAULT 0,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'rejected')),
  requested_by_email text NOT NULL,
  requested_by_role text NOT NULL,
  approved_by_email text,
  approved_at timestamptz,
  approval_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created
  ON public.support_tickets (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_created
  ON public.platform_admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_financial_adjustments_target
  ON public.financial_adjustments (target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket
  ON public.support_ticket_messages (ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_identity_reconciliation_primary
  ON public.identity_reconciliation_cases (primary_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dispute_cases_status
  ON public.dispute_cases (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dispute_timeline_default
  ON public.dispute_timeline_entries (default_id, dispute_case_id, created_at DESC);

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
ALTER TABLE public.group_moderation_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.identity_reconciliation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_timeline_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.platform_admins FROM anon, authenticated;
REVOKE ALL ON TABLE public.support_tickets FROM anon, authenticated;
REVOKE ALL ON TABLE public.support_ticket_messages FROM anon, authenticated;
REVOKE ALL ON TABLE public.identity_reconciliation_cases FROM anon, authenticated;
REVOKE ALL ON TABLE public.dispute_cases FROM anon, authenticated;
REVOKE ALL ON TABLE public.dispute_timeline_entries FROM anon, authenticated;
REVOKE ALL ON TABLE public.platform_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.platform_admin_audit_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_moderation_states FROM anon, authenticated;
REVOKE ALL ON TABLE public.group_moderation_states FROM anon, authenticated;
REVOKE ALL ON TABLE public.financial_adjustments FROM anon, authenticated;
