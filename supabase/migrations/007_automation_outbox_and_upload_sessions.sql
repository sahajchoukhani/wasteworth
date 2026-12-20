-- WasteWorth Migration 007: Upload Session Binding, Notification Outbox, Quotation Decisions, B2B Pipeline & Admin Notifications
-- Additive, idempotent, and non-destructive. Safe to run after 006_admin_quotations_and_audit.sql.

-- 1. Bind unattached uploaded assets to originating upload session hash
ALTER TABLE public.uploaded_assets
  ADD COLUMN IF NOT EXISTS upload_session_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_uploaded_assets_session_hash
  ON public.uploaded_assets (upload_session_hash)
  WHERE request_id IS NULL AND decor_enquiry_id IS NULL;

-- 2. Quotation versioning & customer acceptance/decline state
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    status IN ('ACTIVE', 'SUPERSEDED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED')
  ),
  ADD COLUMN IF NOT EXISTS decision_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_feedback TEXT NOT NULL DEFAULT '';

-- 3. B2B pipeline & secure tracking support on decor_enquiries
ALTER TABLE public.decor_enquiries
  ADD COLUMN IF NOT EXISTS tracking_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS material_preferences TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_requirements TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS follow_up_date DATE;

-- 4. Persistent Transactional Email Outbox (atomic/recoverable delivery queue)
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('request', 'decor_enquiry', 'quotation', 'admin')),
  entity_id TEXT NOT NULL,
  entity_ref TEXT NOT NULL DEFAULT '',
  template_data JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (
    status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED')
  ),
  attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INT NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider TEXT NOT NULL DEFAULT 'resend',
  provider_message_id TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_outbox_status_retry
  ON public.notification_outbox (status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_outbox_entity
  ON public.notification_outbox (entity_type, entity_id);

DROP TRIGGER IF EXISTS trg_notification_outbox_updated_at ON public.notification_outbox;
CREATE TRIGGER trg_notification_outbox_updated_at
  BEFORE UPDATE ON public.notification_outbox
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view notification outbox" ON public.notification_outbox;
CREATE POLICY "Admins can view notification outbox"
  ON public.notification_outbox FOR SELECT
  USING (public.is_admin());

-- 5. In-App Admin Notification Centre
CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (
    kind IN ('new_request', 'new_decor_enquiry', 'quotation_accepted', 'quotation_declined', 'email_failed', 'follow_up')
  ),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('request', 'decor_enquiry', 'quotation', 'notification')),
  entity_id TEXT NOT NULL,
  entity_ref TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_created
  ON public.admin_notifications (is_read, created_at DESC);

ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage admin notifications" ON public.admin_notifications;
CREATE POLICY "Admins can manage admin notifications"
  ON public.admin_notifications FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
