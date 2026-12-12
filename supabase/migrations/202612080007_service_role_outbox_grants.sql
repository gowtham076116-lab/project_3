-- =============================================================================
-- Migration 0007: Explicit service_role Grants for product_sheet_outbox &
--                 PostgREST Schema Cache Reload
-- =============================================================================

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public.product_sheet_outbox TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.product_sheet_outbox_id_seq TO service_role;

-- Ensure service_role retains full access across all public tables & sequences
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Trigger PostgREST to reload its schema cache immediately
NOTIFY pgrst, 'reload schema';
