-- WasteWorth Migration 002: Production Hardening, Normalized Customers, Uploaded Assets & Public Product Storage
-- Additive, idempotent, and non-destructive. Safe to run after 001_initial_schema.sql.

-- 1. Automatic updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Ensure updated_at exists on admin_users as well
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP TRIGGER IF EXISTS trg_admin_users_updated_at ON public.admin_users;
CREATE TRIGGER trg_admin_users_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_requests_updated_at ON public.customization_requests;
CREATE TRIGGER trg_requests_updated_at
  BEFORE UPDATE ON public.customization_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_decor_updated_at ON public.decor_enquiries;
CREATE TRIGGER trg_decor_updated_at
  BEFORE UPDATE ON public.decor_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Persistent Customers Table (normalized customer identity across enquiries)
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  preferred_contact TEXT NOT NULL DEFAULT 'WhatsApp' CHECK (
    preferred_contact IN ('WhatsApp', 'Email', 'Phone')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_lower
  ON public.customers (LOWER(email));

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Link requests and decor enquiries to customers (nullable for non-destructive migration)
ALTER TABLE public.customization_requests
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS preferred_contact TEXT NOT NULL DEFAULT 'WhatsApp'
    CHECK (preferred_contact IN ('WhatsApp', 'Email', 'Phone'));

ALTER TABLE public.decor_enquiries
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_requests_customer_id ON public.customization_requests (customer_id);
CREATE INDEX IF NOT EXISTS idx_decor_customer_id ON public.decor_enquiries (customer_id);

-- 3. Non-negative pricing constraints on customization_requests
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_estimated_price_non_negative'
  ) THEN
    ALTER TABLE public.customization_requests
      ADD CONSTRAINT chk_estimated_price_non_negative
      CHECK (estimated_price IS NULL OR estimated_price >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_final_quoted_price_non_negative'
  ) THEN
    ALTER TABLE public.customization_requests
      ADD CONSTRAINT chk_final_quoted_price_non_negative
      CHECK (final_quoted_price IS NULL OR final_quoted_price >= 0);
  END IF;
END $$;

-- 4. Uploaded Assets Table (tracks every private & public storage object)
CREATE TABLE IF NOT EXISTS public.uploaded_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id TEXT NOT NULL CHECK (bucket_id IN ('customer-uploads', 'product-images')),
  storage_path TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes INT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  folder TEXT NOT NULL CHECK (folder IN ('materials', 'logos', 'products')),
  request_id UUID REFERENCES public.customization_requests(id) ON DELETE SET NULL,
  decor_enquiry_id UUID REFERENCES public.decor_enquiries(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_uploaded_assets_request_id ON public.uploaded_assets (request_id);
CREATE INDEX IF NOT EXISTS idx_uploaded_assets_decor_id ON public.uploaded_assets (decor_enquiry_id);
CREATE INDEX IF NOT EXISTS idx_uploaded_assets_bucket_folder ON public.uploaded_assets (bucket_id, folder);

-- 5. Enable Row Level Security on new tables
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_assets ENABLE ROW LEVEL SECURITY;

-- RLS: customers (strictly admin-only read/write; public inserts go through server service_role)
DROP POLICY IF EXISTS "Admins can view customers" ON public.customers;
CREATE POLICY "Admins can view customers"
  ON public.customers FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update customers" ON public.customers;
CREATE POLICY "Admins can update customers"
  ON public.customers FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete customers" ON public.customers;
CREATE POLICY "Admins can delete customers"
  ON public.customers FOR DELETE
  USING (public.is_admin());

-- RLS: uploaded_assets (strictly admin-only)
DROP POLICY IF EXISTS "Admins can view uploaded assets" ON public.uploaded_assets;
CREATE POLICY "Admins can view uploaded assets"
  ON public.uploaded_assets FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update uploaded assets" ON public.uploaded_assets;
CREATE POLICY "Admins can update uploaded assets"
  ON public.uploaded_assets FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete uploaded assets" ON public.uploaded_assets;
CREATE POLICY "Admins can delete uploaded assets"
  ON public.uploaded_assets FOR DELETE
  USING (public.is_admin());

-- Ensure admin delete policies exist on requests & decor enquiries
DROP POLICY IF EXISTS "Admins can delete customization requests" ON public.customization_requests;
CREATE POLICY "Admins can delete customization requests"
  ON public.customization_requests FOR DELETE
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete decor enquiries" ON public.decor_enquiries;
CREATE POLICY "Admins can delete decor enquiries"
  ON public.decor_enquiries FOR DELETE
  USING (public.is_admin());

-- 6. Storage Buckets
-- Private bucket for customer waste photos & institutional logos (re-affirms 001)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'customer-uploads',
  'customer-uploads',
  FALSE,
  4194304,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public bucket for published product photography
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = TRUE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS Policies: customer-uploads (private — admin read/delete only; server uploads via service_role)
DROP POLICY IF EXISTS "Admins can read customer uploads" ON storage.objects;
CREATE POLICY "Admins can read customer uploads"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'customer-uploads' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete customer uploads" ON storage.objects;
CREATE POLICY "Admins can delete customer uploads"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'customer-uploads' AND public.is_admin());

-- Storage RLS Policies: product-images (public read; admin write/delete)
DROP POLICY IF EXISTS "Public can read product images" ON storage.objects;
CREATE POLICY "Public can read product images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Admins can insert product images" ON storage.objects;
CREATE POLICY "Admins can insert product images"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can update product images" ON storage.objects;
CREATE POLICY "Admins can update product images"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete product images" ON storage.objects;
CREATE POLICY "Admins can delete product images"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'product-images' AND public.is_admin());
