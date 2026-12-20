-- WasteWorth Migration 003: Reference Image Uploads & Abandoned-Asset Cleanup Index
-- Additive, idempotent, and non-destructive. Safe to run after 002_production_hardening.sql.

-- 1. Allow 'references' folder in uploaded_assets
ALTER TABLE public.uploaded_assets
  DROP CONSTRAINT IF EXISTS uploaded_assets_folder_check;

ALTER TABLE public.uploaded_assets
  ADD CONSTRAINT uploaded_assets_folder_check
  CHECK (folder IN ('materials', 'logos', 'references', 'products'));

-- 2. Add reference_image_paths column to customization_requests
ALTER TABLE public.customization_requests
  ADD COLUMN IF NOT EXISTS reference_image_paths TEXT[] NOT NULL DEFAULT '{}';

-- 3. Partial index to speed up abandoned-upload cleanup queries
CREATE INDEX IF NOT EXISTS idx_uploaded_assets_unlinked_created_at
  ON public.uploaded_assets (created_at)
  WHERE request_id IS NULL AND decor_enquiry_id IS NULL AND folder <> 'products';
