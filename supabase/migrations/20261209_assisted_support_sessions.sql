-- Section 15: Assisted Support Mode time-boxed read-only reproduction sessions

CREATE TABLE IF NOT EXISTS public.assisted_support_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_auth_id uuid NOT NULL,
  admin_email text NOT NULL,
  admin_role text NOT NULL,
  target_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 10 CHECK (duration_minutes >= 5 AND duration_minutes <= 30),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'ended'))
);

CREATE INDEX IF NOT EXISTS idx_assisted_support_sessions_admin_target
  ON public.assisted_support_sessions (admin_auth_id, target_user_id, status, expires_at DESC);

ALTER TABLE public.assisted_support_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.assisted_support_sessions FROM anon, authenticated;
