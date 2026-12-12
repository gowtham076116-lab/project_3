-- =============================================================================
-- Migration 0008: Users_Activity Google Sheets Outbox Pipeline
-- Mirrors product_sheet_outbox for public.profiles + public.user_roles +
-- auth.sessions (signup/profile updates, logins, logouts, and backfill).
-- =============================================================================

-- 1. Persist last_logout_at on public.profiles so USER_UPSERT preserves it
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_logout_at TIMESTAMPTZ;

-- 2. Create public.user_sheet_outbox (mirroring public.product_sheet_outbox)
CREATE TABLE IF NOT EXISTS public.user_sheet_outbox (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('USER_UPSERT', 'USER_LOGIN', 'USER_LOGOUT')),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'dead_letter')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT NOT NULL DEFAULT '',
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_sheet_outbox_pending
  ON public.user_sheet_outbox (status, next_retry_at)
  WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_user_sheet_outbox_user
  ON public.user_sheet_outbox (user_id, created_at DESC);

-- 3. Lock down RLS & Grants strictly to service_role
ALTER TABLE public.user_sheet_outbox ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_sheet_outbox FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.user_sheet_outbox_id_seq FROM anon, authenticated;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public.user_sheet_outbox TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.user_sheet_outbox_id_seq TO service_role;

-- 4. Helper: Build normalized Users_Activity snapshot for a given user_id
CREATE OR REPLACE FUNCTION public.build_user_sheet_payload(
  p_user_id UUID,
  p_override_session_status TEXT DEFAULT NULL,
  p_override_last_sign_in_at TIMESTAMPTZ DEFAULT NULL,
  p_override_last_logout_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile RECORD;
  v_auth RECORD;
  v_role TEXT := 'customer';
  v_has_active_session BOOLEAN := FALSE;
  v_session_status TEXT;
  v_full_name TEXT;
  v_email TEXT;
  v_phone TEXT;
  v_account_status TEXT;
  v_last_sign_in_at TIMESTAMPTZ;
  v_last_logout_at TIMESTAMPTZ;
  v_created_at TIMESTAMPTZ;
  v_updated_at TIMESTAMPTZ;
BEGIN
  SELECT
    p.id,
    p.name,
    p.email,
    p.phone,
    p.status,
    p.last_login_at,
    p.last_logout_at,
    p.created_at,
    p.updated_at
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_user_id;

  SELECT
    au.id,
    au.email,
    au.phone,
    au.raw_user_meta_data,
    au.last_sign_in_at,
    au.created_at,
    au.updated_at
  INTO v_auth
  FROM auth.users au
  WHERE au.id = p_user_id;

  IF v_profile.id IS NULL AND v_auth.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT ur.role
  INTO v_role
  FROM public.user_roles ur
  WHERE ur.user_id = p_user_id
  ORDER BY
    CASE ur.role
      WHEN 'super_admin' THEN 1
      WHEN 'staff' THEN 2
      WHEN 'creator' THEN 3
      WHEN 'b2b' THEN 4
      WHEN 'customer' THEN 5
      ELSE 6
    END
  LIMIT 1;

  v_role := COALESCE(v_role, 'customer');

  IF p_override_session_status IS NOT NULL THEN
    v_session_status := p_override_session_status;
  ELSE
    SELECT EXISTS (
      SELECT 1
      FROM auth.sessions s
      WHERE s.user_id = p_user_id
        AND (s.not_after IS NULL OR s.not_after > now())
    )
    INTO v_has_active_session;

    v_session_status := CASE WHEN v_has_active_session THEN 'signed_in' ELSE 'logged_out' END;
  END IF;

  v_email := COALESCE(NULLIF(v_profile.email, ''), lower(COALESCE(v_auth.email, '')));
  v_full_name := COALESCE(
    NULLIF(v_profile.name, ''),
    NULLIF(v_auth.raw_user_meta_data ->> 'name', ''),
    NULLIF(v_auth.raw_user_meta_data ->> 'full_name', ''),
    split_part(COALESCE(v_email, 'user'), '@', 1)
  );
  v_phone := COALESCE(NULLIF(v_profile.phone, ''), COALESCE(v_auth.phone, ''));
  v_account_status := COALESCE(NULLIF(v_profile.status, ''), 'active');
  v_last_sign_in_at := COALESCE(p_override_last_sign_in_at, v_auth.last_sign_in_at, v_profile.last_login_at);
  v_last_logout_at := COALESCE(p_override_last_logout_at, v_profile.last_logout_at);
  v_created_at := COALESCE(v_profile.created_at, v_auth.created_at, now());
  v_updated_at := COALESCE(v_profile.updated_at, v_auth.updated_at, now());

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'full_name', v_full_name,
    'email', v_email,
    'phone', v_phone,
    'role', v_role,
    'account_status', v_account_status,
    'session_status', v_session_status,
    'last_sign_in_at', v_last_sign_in_at,
    'last_logout_at', v_last_logout_at,
    'created_at', v_created_at,
    'updated_at', v_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.build_user_sheet_payload(UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_user_sheet_payload(UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

-- 5. Trigger on public.profiles (AFTER INSERT OR UPDATE) -> USER_UPSERT
CREATE OR REPLACE FUNCTION public.enqueue_user_sheet_outbox_from_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_payload JSONB;
BEGIN
  IF current_setting('blendsy.skip_profile_outbox', true) = 'on' THEN
    RETURN NEW;
  END IF;

  v_payload := public.build_user_sheet_payload(NEW.id);
  IF v_payload IS NOT NULL THEN
    INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
    VALUES (NEW.id, 'USER_UPSERT', v_payload);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sheet_outbox ON public.profiles;
CREATE TRIGGER trg_profiles_sheet_outbox
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_user_sheet_outbox_from_profile();

-- 6. Trigger on public.user_roles (role upgrades/changes) -> USER_UPSERT
CREATE OR REPLACE FUNCTION public.enqueue_user_sheet_outbox_from_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID;
  v_payload JSONB;
BEGIN
  -- Avoid duplicate USER_UPSERT on initial signup where 'customer' is inserted right after profiles
  IF TG_OP = 'INSERT' AND NEW.role = 'customer' THEN
    RETURN NEW;
  END IF;

  v_user_id := COALESCE(NEW.user_id, OLD.user_id);
  IF v_user_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_payload := public.build_user_sheet_payload(v_user_id);
  IF v_payload IS NOT NULL THEN
    INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
    VALUES (v_user_id, 'USER_UPSERT', v_payload);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_user_roles_sheet_outbox ON public.user_roles;
CREATE TRIGGER trg_user_roles_sheet_outbox
  AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_user_sheet_outbox_from_role();

-- 7. Trigger on auth.sessions (AFTER INSERT OR DELETE) -> USER_LOGIN / USER_LOGOUT
CREATE OR REPLACE FUNCTION public.enqueue_user_sheet_outbox_from_session()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_has_other_session BOOLEAN := FALSE;
  v_session_status TEXT;
  v_payload JSONB;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_now := COALESCE(NEW.created_at, now());

    PERFORM set_config('blendsy.skip_profile_outbox', 'on', true);
    UPDATE public.profiles
    SET last_login_at = GREATEST(COALESCE(last_login_at, v_now), v_now),
        updated_at = now()
    WHERE id = NEW.user_id;
    PERFORM set_config('blendsy.skip_profile_outbox', 'off', true);

    v_payload := public.build_user_sheet_payload(
      NEW.user_id,
      'signed_in',
      v_now,
      NULL
    );

    IF v_payload IS NOT NULL THEN
      INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
      VALUES (NEW.user_id, 'USER_LOGIN', v_payload);
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT EXISTS (
      SELECT 1
      FROM auth.sessions s
      WHERE s.user_id = OLD.user_id
        AND (s.not_after IS NULL OR s.not_after > now())
    )
    INTO v_has_other_session;

    v_session_status := CASE WHEN v_has_other_session THEN 'signed_in' ELSE 'logged_out' END;

    PERFORM set_config('blendsy.skip_profile_outbox', 'on', true);
    UPDATE public.profiles
    SET last_logout_at = v_now,
        updated_at = now()
    WHERE id = OLD.user_id;
    PERFORM set_config('blendsy.skip_profile_outbox', 'off', true);

    v_payload := public.build_user_sheet_payload(
      OLD.user_id,
      v_session_status,
      NULL,
      v_now
    );

    IF v_payload IS NOT NULL THEN
      INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
      VALUES (OLD.user_id, 'USER_LOGOUT', v_payload);
    END IF;

    RETURN OLD;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_sessions_sheet_outbox ON auth.sessions;
CREATE TRIGGER trg_auth_sessions_sheet_outbox
  AFTER INSERT OR DELETE ON auth.sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_user_sheet_outbox_from_session();

-- 8. Backfill all existing users from public.profiles into public.user_sheet_outbox
INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
SELECT
  p.id,
  'USER_UPSERT',
  public.build_user_sheet_payload(p.id)
FROM public.profiles p;

-- 9. Reload PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
