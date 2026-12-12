-- =============================================================================
-- Migration 202612090005: Include extensions schema in order/payment RPC search_path
-- Fixes "function gen_random_bytes(integer) does not exist" in Supabase Postgres
-- where pgcrypto lives in the extensions schema.
-- =============================================================================

ALTER FUNCTION public.create_order_and_reserve_stock(UUID, TEXT, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, INT)
  SET search_path = public, auth, extensions;

ALTER FUNCTION public.confirm_razorpay_payment(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)
  SET search_path = public, auth, extensions;

ALTER FUNCTION public.release_expired_reservations(TEXT)
  SET search_path = public, auth, extensions;

NOTIFY pgrst, 'reload schema';
