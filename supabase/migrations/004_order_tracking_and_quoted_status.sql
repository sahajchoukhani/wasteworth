-- WasteWorth Migration 004: QUOTED status, Secure Tracking Token Hash & Idempotency Key
-- Additive, idempotent, and non-destructive. Safe to run after 003_upload_references_and_cleanup.sql.

-- 1. Extend status check constraints to support QUOTED (preserving all existing statuses)
ALTER TABLE public.customization_requests
  DROP CONSTRAINT IF EXISTS customization_requests_status_check;

ALTER TABLE public.customization_requests
  ADD CONSTRAINT customization_requests_status_check CHECK (
    status IN ('NEW', 'UNDER_REVIEW', 'QUOTED', 'ACCEPTED', 'REJECTED', 'IN_PRODUCTION', 'COMPLETED')
  );

ALTER TABLE public.decor_enquiries
  DROP CONSTRAINT IF EXISTS decor_enquiries_status_check;

ALTER TABLE public.decor_enquiries
  ADD CONSTRAINT decor_enquiries_status_check CHECK (
    status IN ('NEW', 'UNDER_REVIEW', 'QUOTED', 'ACCEPTED', 'REJECTED', 'IN_PRODUCTION', 'COMPLETED')
  );

-- 2. Add hashed tracking token & idempotency key for duplicate-submission protection
ALTER TABLE public.customization_requests
  ADD COLUMN IF NOT EXISTS tracking_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_requests_idempotency_key
  ON public.customization_requests (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
