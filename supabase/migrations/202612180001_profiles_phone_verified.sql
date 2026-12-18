-- =============================================================================
-- Migration 202612180001: Add phone_verified & phone_verified_at to public.profiles
-- =============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';
