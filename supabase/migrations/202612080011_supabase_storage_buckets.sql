-- =============================================================================
-- Migration 0011: Supabase Storage Buckets & RLS Policies
-- Primary storage for product images, COA documents, and private GST invoices
-- =============================================================================

-- 1. Role helper supporting ARRAY['admin','staff'] (maps 'admin' to 'super_admin'
--    in public.user_roles as well as active staff profiles)
CREATE OR REPLACE FUNCTION public.has_any_role(p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND (
          ur.role = ANY(p_roles)
          OR ('admin' = ANY(p_roles) AND ur.role = 'super_admin')
        )
    )
    OR (
      'staff' = ANY(p_roles)
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.is_staff = TRUE
          AND p.status = 'active'
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.has_any_role(TEXT[]) TO authenticated, service_role;

-- 2. Provision Storage Buckets (idempotent upsert)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'product-images',
    'product-images',
    TRUE,
    5242880,
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/avif']
  ),
  (
    'coa-documents',
    'coa-documents',
    TRUE,
    10485760,
    ARRAY['application/pdf', 'image/png', 'image/jpeg']
  ),
  (
    'invoices',
    'invoices',
    FALSE,
    10485760,
    ARRAY['application/pdf']
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. RLS Policies on storage.objects

-- Public SELECT on product-images and coa-documents
DROP POLICY IF EXISTS blendsy_public_read_product_and_coa ON storage.objects;
CREATE POLICY blendsy_public_read_product_and_coa
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id IN ('product-images', 'coa-documents'));

-- Authenticated SELECT on private invoices: admin/staff OR owner prefix (<auth.uid()>/...)
DROP POLICY IF EXISTS blendsy_authenticated_read_invoices ON storage.objects;
CREATE POLICY blendsy_authenticated_read_invoices
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'invoices'
    AND (
      public.has_any_role(ARRAY['admin', 'staff'])
      OR name LIKE (auth.uid()::text || '/%')
    )
  );

-- Admin / Staff INSERT on product-images, coa-documents, and invoices
DROP POLICY IF EXISTS blendsy_admin_staff_insert_objects ON storage.objects;
CREATE POLICY blendsy_admin_staff_insert_objects
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('product-images', 'coa-documents', 'invoices')
    AND public.has_any_role(ARRAY['admin', 'staff'])
  );

-- Admin / Staff UPDATE on product-images, coa-documents, and invoices
DROP POLICY IF EXISTS blendsy_admin_staff_update_objects ON storage.objects;
CREATE POLICY blendsy_admin_staff_update_objects
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('product-images', 'coa-documents', 'invoices')
    AND public.has_any_role(ARRAY['admin', 'staff'])
  )
  WITH CHECK (
    bucket_id IN ('product-images', 'coa-documents', 'invoices')
    AND public.has_any_role(ARRAY['admin', 'staff'])
  );

-- Admin / Staff DELETE on product-images, coa-documents, and invoices
DROP POLICY IF EXISTS blendsy_admin_staff_delete_objects ON storage.objects;
CREATE POLICY blendsy_admin_staff_delete_objects
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('product-images', 'coa-documents', 'invoices')
    AND public.has_any_role(ARRAY['admin', 'staff'])
  );

NOTIFY pgrst, 'reload schema';
