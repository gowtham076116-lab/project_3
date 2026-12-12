-- =============================================================================
-- Migration 202612090003: Storage Path Schema Columns, Invoice RLS Alignment &
-- Full Database Security Hardening (RLS, anon write revocation, search_path)
-- =============================================================================

-- 1. Storage path columns on products & orders
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS gallery_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS invoice_storage_path TEXT NOT NULL DEFAULT '';

-- 2. Align invoices storage.objects SELECT policy with deterministic users/<uid>/invoices/<order>.pdf paths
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
      OR name LIKE ('users/' || auth.uid()::text || '/%')
    )
  );

-- 3. Full Security Hardening:
--    a) Guarantee EVERY table in public schema has ROW LEVEL SECURITY enabled (relrowsecurity = true)
--    b) Revoke ALL write privileges (INSERT, UPDATE, DELETE, TRUNCATE) from anon across all public tables
--    c) Explicitly lock down admin, RBAC, and outbox tables from anon & authenticated
--    d) Standardize EVERY SECURITY DEFINER function in public schema to SET search_path = public, auth
DO $$
DECLARE
  v_tbl RECORD;
  v_fn RECORD;
BEGIN
  -- 3a. Enable RLS on every base table in public schema
  FOR v_tbl IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', v_tbl.schemaname, v_tbl.tablename);
  END LOOP;

  -- 3b. Standardize SET search_path = public, auth on all SECURITY DEFINER functions in public
  FOR v_fn IN
    SELECT
      p.oid::regprocedure AS fn_sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = TRUE
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, auth', v_fn.fn_sig);
  END LOOP;
END;
$$;

-- Also lock search_path on set_updated_at trigger utility
ALTER FUNCTION public.set_updated_at() SET search_path = public, auth;

-- 3c. Defense-in-depth privilege revocations: anon can NEVER write to any public table
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon;

-- Strictly lock outbox, webhook, notification log, RBAC & admin settings tables from anon/authenticated
REVOKE ALL ON TABLE public.product_sheet_outbox FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_sheet_outbox FROM anon, authenticated;
REVOKE ALL ON TABLE public.order_sheet_outbox FROM anon, authenticated;
REVOKE ALL ON TABLE public.webhook_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.notification_logs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.staff_roles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.staff_tasks FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.staff_login_history FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.store_settings FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.saved_reports FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.inventory_batches FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.ingredients FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.stock_movements FROM anon, authenticated;

-- Ensure service_role retains complete operational grants
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

NOTIFY pgrst, 'reload schema';
