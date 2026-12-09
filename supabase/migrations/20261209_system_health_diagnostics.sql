-- Section 13: System Health & Diagnostics tables for SabiSpend Platform Control Centre

CREATE TABLE IF NOT EXISTS public.system_error_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  error_reference text UNIQUE NOT NULL,
  affected_module text NOT NULL,
  error_category text NOT NULL CHECK (error_category IN ('server_error', 'server_action', 'api_response', 'database_operation', 'authentication', 'background_job')),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'investigating' CHECK (status IN ('open', 'investigating', 'mitigated', 'resolved')),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  safe_diagnostic_message text NOT NULL,
  technical_log_path text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  resolved_by_email text,
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.background_job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_key text NOT NULL,
  job_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('succeeded', 'failed', 'running', 'skipped')),
  records_processed integer NOT NULL DEFAULT 0,
  error_reference text,
  summary text,
  executed_at timestamptz NOT NULL DEFAULT now(),
  next_execution_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_system_error_events_status_occurred
  ON public.system_error_events (status, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_background_job_runs_key_executed
  ON public.background_job_runs (job_key, executed_at DESC);

ALTER TABLE public.system_error_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.background_job_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.system_error_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.background_job_runs FROM anon, authenticated;
