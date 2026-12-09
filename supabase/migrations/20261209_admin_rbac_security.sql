-- Section 14: Platform Administrator Management (6-role RBAC, MFA policy & session revocation/expiry)

ALTER TABLE public.platform_admins DROP CONSTRAINT IF EXISTS platform_admins_role_check;

ALTER TABLE public.platform_admins
  ADD CONSTRAINT platform_admins_role_check
  CHECK (role IN ('super_admin', 'platform_admin', 'support', 'finance_ops', 'tech_admin', 'auditor'));

ALTER TABLE public.platform_admins ADD COLUMN IF NOT EXISTS require_mfa boolean NOT NULL DEFAULT false;
ALTER TABLE public.platform_admins ADD COLUMN IF NOT EXISTS max_session_hours integer NOT NULL DEFAULT 12;
ALTER TABLE public.platform_admins ADD COLUMN IF NOT EXISTS session_revoked_after timestamptz;
ALTER TABLE public.platform_admins ADD COLUMN IF NOT EXISTS last_active_at timestamptz;
ALTER TABLE public.platform_admins ADD COLUMN IF NOT EXISTS last_aal text;
