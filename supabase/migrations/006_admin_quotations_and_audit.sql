-- WasteWorth Migration 006: Admin Quotations, Audit Logs, Customer Updates & CANCELLED Status
-- Additive, idempotent, and non-destructive. Safe to run after 005_rate_limits.sql.

-- 1. Extend status check constraints to include CANCELLED (preserving all existing statuses)
ALTER TABLE public.customization_requests
  DROP CONSTRAINT IF EXISTS customization_requests_status_check;

ALTER TABLE public.customization_requests
  ADD CONSTRAINT customization_requests_status_check CHECK (
    status IN ('NEW', 'UNDER_REVIEW', 'QUOTED', 'ACCEPTED', 'REJECTED', 'IN_PRODUCTION', 'COMPLETED', 'CANCELLED')
  );

ALTER TABLE public.decor_enquiries
  DROP CONSTRAINT IF EXISTS decor_enquiries_status_check;

ALTER TABLE public.decor_enquiries
  ADD CONSTRAINT decor_enquiries_status_check CHECK (
    status IN ('NEW', 'UNDER_REVIEW', 'QUOTED', 'ACCEPTED', 'REJECTED', 'IN_PRODUCTION', 'COMPLETED', 'CANCELLED')
  );

-- 2. Customer-visible update note & optional B2B event fields
ALTER TABLE public.customization_requests
  ADD COLUMN IF NOT EXISTS customer_update_note TEXT NOT NULL DEFAULT '';

ALTER TABLE public.decor_enquiries
  ADD COLUMN IF NOT EXISTS customer_update_note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS event_date DATE,
  ADD COLUMN IF NOT EXISTS event_location TEXT NOT NULL DEFAULT '';

-- 3. Persistent Quotations Table (integer-paise arithmetic to avoid floating-point errors)
CREATE TABLE IF NOT EXISTS public.quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.customization_requests(id) ON DELETE CASCADE,
  decor_enquiry_id UUID REFERENCES public.decor_enquiries(id) ON DELETE CASCADE,
  base_price_paise INT NOT NULL DEFAULT 0 CHECK (base_price_paise >= 0),
  customization_fee_paise INT NOT NULL DEFAULT 0 CHECK (customization_fee_paise >= 0),
  material_fee_paise INT NOT NULL DEFAULT 0 CHECK (material_fee_paise >= 0),
  discount_paise INT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  shipping_fee_paise INT NOT NULL DEFAULT 0 CHECK (shipping_fee_paise >= 0),
  final_total_paise INT NOT NULL DEFAULT 0 CHECK (final_total_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  valid_until DATE,
  customer_notes TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID,
  created_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_quotation_single_parent CHECK (
    (request_id IS NOT NULL)::INT + (decor_enquiry_id IS NOT NULL)::INT = 1
  )
);

CREATE INDEX IF NOT EXISTS idx_quotations_request_id ON public.quotations (request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotations_decor_id ON public.quotations (decor_enquiry_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_quotations_updated_at ON public.quotations;
CREATE TRIGGER trg_quotations_updated_at
  BEFORE UPDATE ON public.quotations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage quotations" ON public.quotations;
CREATE POLICY "Admins can manage quotations"
  ON public.quotations FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Immutable Admin Audit Logs Table
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID,
  actor_email TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN ('request', 'decor_enquiry', 'quotation', 'product', 'customer', 'upload', 'system')
  ),
  entity_id TEXT NOT NULL,
  entity_ref TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.admin_audit_logs (entity_type, entity_id);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Append-only from server service_role; admins may read but never mutate or delete audit records
DROP POLICY IF EXISTS "Admins can view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can view audit logs"
  ON public.admin_audit_logs FOR SELECT
  USING (public.is_admin());

-- 5. Safe Expired Rate-Limit Cleanup RPC (service_role only)
CREATE OR REPLACE FUNCTION public.cleanup_expired_rate_limits()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INT := 0;
BEGIN
  DELETE FROM public.api_rate_limits
  WHERE reset_at < NOW() - INTERVAL '1 hour';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_rate_limits() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_expired_rate_limits() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_rate_limits() TO service_role;
