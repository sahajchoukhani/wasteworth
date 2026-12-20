-- WasteWorth Migration 005: Distributed Serverless Rate Limiting
-- Additive, idempotent, and non-destructive. Safe to run after 004_order_tracking_and_quoted_status.sql.

-- 1. Rate-limit bucket table (server service_role only; RLS blocks all anon/auth access)
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hit_count INT NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

-- Explicitly no anon/authenticated policies: only server service_role may read/write.
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_reset_at
  ON public.api_rate_limits (reset_at);

-- 2. Atomic check-and-increment function safe across concurrent Vercel serverless instances
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_bucket_key TEXT,
  p_max_requests INT,
  p_window_seconds INT
)
RETURNS TABLE(allowed BOOLEAN, retry_after_sec INT, current_count INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_reset TIMESTAMPTZ := v_now + make_interval(secs => GREATEST(1, p_window_seconds));
  v_row public.api_rate_limits%ROWTYPE;
BEGIN
  INSERT INTO public.api_rate_limits (bucket_key, hit_count, reset_at, updated_at)
  VALUES (p_bucket_key, 1, v_reset, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hit_count = CASE
      WHEN public.api_rate_limits.reset_at <= v_now THEN 1
      ELSE public.api_rate_limits.hit_count + 1
    END,
    reset_at = CASE
      WHEN public.api_rate_limits.reset_at <= v_now THEN v_reset
      ELSE public.api_rate_limits.reset_at
    END,
    updated_at = v_now
  RETURNING * INTO v_row;

  IF v_row.hit_count > p_max_requests THEN
    RETURN QUERY SELECT
      FALSE,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.reset_at - v_now)))::INT),
      v_row.hit_count;
  ELSE
    RETURN QUERY SELECT
      TRUE,
      0,
      v_row.hit_count;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(TEXT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(TEXT, INT, INT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(TEXT, INT, INT) TO service_role;
