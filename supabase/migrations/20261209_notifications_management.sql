-- Section 12: Notifications Management tables for SabiSpend Platform Control Centre

CREATE TABLE IF NOT EXISTS public.broadcast_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('scheduled_maintenance', 'feature_announcement', 'security_notification', 'policy_update', 'operational_notice')),
  audience_type text NOT NULL CHECK (audience_type IN ('all_users', 'registered_users', 'guest_users', 'selected_groups', 'affected_users')),
  target_filter jsonb NOT NULL DEFAULT '{}'::jsonb,
  channel text NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email', 'sms', 'whatsapp')),
  message_body text NOT NULL,
  estimated_recipient_count integer NOT NULL DEFAULT 0,
  confirmed_recipient_count integer,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('draft', 'pending_approval', 'approved', 'sent', 'partially_failed', 'cancelled')),
  created_by_email text NOT NULL,
  approved_by_email text,
  approved_at timestamptz,
  dispatched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id uuid REFERENCES public.broadcast_announcements(id) ON DELETE SET NULL,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  recipient_label text NOT NULL,
  template_key text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app', 'email', 'sms', 'whatsapp')),
  provider_name text DEFAULT 'internal_dispatcher',
  provider_message_id text,
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'failed', 'retried')),
  rendered_subject text,
  rendered_body text NOT NULL,
  retry_count integer NOT NULL DEFAULT 0,
  error_message text,
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_announcements_status_created
  ON public.broadcast_announcements (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_status_created
  ON public.notification_deliveries (delivery_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_broadcast
  ON public.notification_deliveries (broadcast_id, created_at DESC);

ALTER TABLE public.broadcast_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.broadcast_announcements FROM anon, authenticated;
REVOKE ALL ON TABLE public.notification_deliveries FROM anon, authenticated;
