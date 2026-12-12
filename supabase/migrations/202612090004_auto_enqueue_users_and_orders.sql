-- =============================================================================
-- Migration 202612090004: Auto-Enqueue Users & Orders for Google Sheets Sync
-- - Expands user_sheet_outbox event types to include USER_SIGNUP
-- - Installs trg_profiles_sheet_sync (AFTER INSERT OR UPDATE on public.profiles)
-- - Aligns trg_orders_sheet_sync (AFTER INSERT OR UPDATE on public.orders)
-- - Adds public.log_user_sheet_event(p_event_type, p_user_id) RPC
-- - Backfills ALL current users (auth.users + profiles + user_roles) right now
-- =============================================================================

-- 1. Allow USER_SIGNUP alongside USER_UPSERT / USER_LOGIN / USER_LOGOUT
ALTER TABLE public.user_sheet_outbox
  DROP CONSTRAINT IF EXISTS user_sheet_outbox_event_type_check;

UPDATE public.user_sheet_outbox
SET event_type = CASE
  WHEN upper(trim(COALESCE(event_type, ''))) IN ('USER_SIGNUP', 'USER_UPSERT', 'USER_LOGIN', 'USER_LOGOUT') THEN upper(trim(event_type))
  WHEN upper(trim(COALESCE(event_type, ''))) IN ('SIGNUP', 'USER_CREATED', 'SIGNED_UP') THEN 'USER_SIGNUP'
  WHEN upper(trim(COALESCE(event_type, ''))) IN ('LOGIN', 'SIGNED_IN') THEN 'USER_LOGIN'
  WHEN upper(trim(COALESCE(event_type, ''))) IN ('LOGOUT', 'SIGNED_OUT') THEN 'USER_LOGOUT'
  ELSE 'USER_UPSERT'
END
WHERE event_type IS NULL
   OR event_type NOT IN ('USER_SIGNUP', 'USER_UPSERT', 'USER_LOGIN', 'USER_LOGOUT');

ALTER TABLE public.user_sheet_outbox
  ADD CONSTRAINT user_sheet_outbox_event_type_check
  CHECK (event_type IN ('USER_SIGNUP', 'USER_UPSERT', 'USER_LOGIN', 'USER_LOGOUT'));

-- 2. Update build_user_sheet_payload to resolve role cleanly (mapping super_admin -> admin)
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
  v_raw_role TEXT;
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
    p.is_staff,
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

  -- Check public.user_roles first (highest privilege wins), then profiles.is_staff, else 'customer'
  SELECT ur.role
  INTO v_raw_role
  FROM public.user_roles ur
  WHERE ur.user_id = p_user_id
  ORDER BY
    CASE ur.role
      WHEN 'super_admin' THEN 1
      WHEN 'admin' THEN 1
      WHEN 'staff' THEN 2
      WHEN 'creator' THEN 3
      WHEN 'b2b' THEN 4
      WHEN 'customer' THEN 5
      ELSE 6
    END
  LIMIT 1;

  v_email := COALESCE(NULLIF(v_profile.email, ''), lower(COALESCE(v_auth.email, '')));

  IF v_raw_role IN ('super_admin', 'admin') OR lower(COALESCE(v_email, '')) = 'admin@blendsy.in' THEN
    v_role := 'admin';
  ELSIF v_raw_role IS NOT NULL THEN
    v_role := v_raw_role;
  ELSIF COALESCE(v_profile.is_staff, FALSE) THEN
    v_role := 'staff';
  ELSE
    v_role := 'customer';
  END IF;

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

  v_full_name := COALESCE(
    NULLIF(v_profile.name, ''),
    NULLIF(v_auth.raw_user_meta_data ->> 'name', ''),
    NULLIF(v_auth.raw_user_meta_data ->> 'full_name', ''),
    split_part(COALESCE(v_email, 'user'), '@', 1)
  );
  v_phone := COALESCE(
    NULLIF(v_profile.phone, ''),
    NULLIF(v_auth.raw_user_meta_data ->> 'phone', ''),
    COALESCE(v_auth.phone, '')
  );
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

-- 3. Trigger trg_profiles_sheet_sync (AFTER INSERT OR UPDATE ON public.profiles)
CREATE OR REPLACE FUNCTION public.enqueue_profiles_sheet_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_event TEXT := CASE WHEN TG_OP = 'INSERT' THEN 'USER_SIGNUP' ELSE 'USER_UPSERT' END;
  v_payload JSONB;
BEGIN
  IF current_setting('blendsy.skip_profile_outbox', true) = 'on' THEN
    RETURN NEW;
  END IF;

  v_payload := public.build_user_sheet_payload(NEW.id);
  IF v_payload IS NOT NULL THEN
    INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
    VALUES (NEW.id, v_event, v_payload);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sheet_outbox ON public.profiles;
DROP TRIGGER IF EXISTS trg_profiles_sheet_sync ON public.profiles;
CREATE TRIGGER trg_profiles_sheet_sync
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_profiles_sheet_sync();

-- 4. Standardize orders trigger name to trg_orders_sheet_sync (no duplicate trigger)
DROP TRIGGER IF EXISTS trg_orders_sheet_outbox ON public.orders;
DROP TRIGGER IF EXISTS trg_orders_sheet_sync ON public.orders;
CREATE TRIGGER trg_orders_sheet_sync
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_order_sheet_sync();

-- 5. RPC: public.log_user_sheet_event(p_event_type, p_user_id DEFAULT NULL)
--    Works via auth.uid() OR explicit p_user_id (allowed for anon ONLY when p_user_id exists
--    in auth.users created within the last 5 minutes, e.g. brand-new signup before email confirm).
CREATE OR REPLACE FUNCTION public.log_user_sheet_event(
  p_event_type TEXT,
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_target_uid UUID;
  v_event TEXT;
  v_now TIMESTAMPTZ := now();
  v_recent_signup BOOLEAN := FALSE;
  v_auth_row RECORD;
  v_payload JSONB;
  v_override_status TEXT := NULL;
  v_override_signin TIMESTAMPTZ := NULL;
  v_override_logout TIMESTAMPTZ := NULL;
  v_already_queued BOOLEAN := FALSE;
BEGIN
  v_event := upper(trim(COALESCE(p_event_type, 'USER_UPSERT')));
  IF v_event NOT IN ('USER_SIGNUP', 'USER_UPSERT', 'USER_LOGIN', 'USER_LOGOUT') THEN
    v_event := 'USER_UPSERT';
  END IF;

  IF v_caller_uid IS NOT NULL THEN
    IF p_user_id IS NOT NULL AND p_user_id <> v_caller_uid AND NOT public.has_any_role(ARRAY['admin', 'staff']) THEN
      RAISE EXCEPTION 'Forbidden: cannot log user sheet event for another user.'
        USING ERRCODE = '42501';
    END IF;
    v_target_uid := COALESCE(p_user_id, v_caller_uid);
  ELSE
    -- Unauthenticated / pre-confirmation signup flow: strictly verify recent auth.users row (<= 5 min)
    IF p_user_id IS NULL THEN
      RAISE EXCEPTION 'Forbidden: authentication or valid newly registered user_id required.'
        USING ERRCODE = '42501';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM auth.users au
      WHERE au.id = p_user_id
        AND au.created_at >= (now() - interval '5 minutes')
    )
    INTO v_recent_signup;

    IF NOT v_recent_signup THEN
      RAISE EXCEPTION 'Forbidden: user_id is not a newly created account within the last 5 minutes.'
        USING ERRCODE = '42501';
    END IF;

    v_target_uid := p_user_id;
  END IF;

  -- Ensure profile row exists for target user without double-triggering
  SELECT id, email, phone, raw_user_meta_data
  INTO v_auth_row
  FROM auth.users
  WHERE id = v_target_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'User not found.');
  END IF;

  PERFORM set_config('blendsy.skip_profile_outbox', 'on', true);

  INSERT INTO public.profiles (id, email, name, phone)
  VALUES (
    v_auth_row.id,
    lower(COALESCE(v_auth_row.email, '')),
    COALESCE(
      NULLIF(v_auth_row.raw_user_meta_data ->> 'name', ''),
      NULLIF(v_auth_row.raw_user_meta_data ->> 'full_name', ''),
      split_part(COALESCE(v_auth_row.email, 'user'), '@', 1)
    ),
    COALESCE(NULLIF(v_auth_row.raw_user_meta_data ->> 'phone', ''), COALESCE(v_auth_row.phone, ''))
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_auth_row.id, 'customer')
  ON CONFLICT (user_id, role) DO NOTHING;

  IF v_event = 'USER_LOGIN' THEN
    v_override_status := 'signed_in';
    v_override_signin := v_now;
    UPDATE public.profiles
    SET last_login_at = v_now, updated_at = v_now
    WHERE id = v_target_uid;
  ELSIF v_event = 'USER_LOGOUT' THEN
    v_override_status := 'logged_out';
    v_override_logout := v_now;
    UPDATE public.profiles
    SET last_logout_at = v_now, updated_at = v_now
    WHERE id = v_target_uid;
  END IF;

  PERFORM set_config('blendsy.skip_profile_outbox', 'off', true);

  -- Avoid duplicate outbox rows if a DB trigger already enqueued the same event in the last 3 seconds
  SELECT EXISTS (
    SELECT 1
    FROM public.user_sheet_outbox uso
    WHERE uso.user_id = v_target_uid
      AND uso.event_type = v_event
      AND uso.created_at >= (v_now - interval '3 seconds')
  )
  INTO v_already_queued;

  IF v_already_queued THEN
    RETURN jsonb_build_object('ok', TRUE, 'deduped', TRUE, 'user_id', v_target_uid, 'event_type', v_event);
  END IF;

  v_payload := public.build_user_sheet_payload(
    v_target_uid,
    v_override_status,
    v_override_signin,
    v_override_logout
  );

  IF v_payload IS NOT NULL THEN
    INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
    VALUES (v_target_uid, v_event, v_payload);
  END IF;

  RETURN jsonb_build_object('ok', TRUE, 'enqueued', TRUE, 'user_id', v_target_uid, 'event_type', v_event);
END;
$$;

REVOKE ALL ON FUNCTION public.log_user_sheet_event(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_user_sheet_event(TEXT, UUID) TO anon, authenticated, service_role;

-- 6. Immediately backfill ALL current users (auth.users + public.profiles + public.user_roles)
--    so admin@blendsy.in (as admin) and all existing/new customers sync into Users_Activity right now.
DO $$
BEGIN
  PERFORM set_config('blendsy.skip_profile_outbox', 'on', true);

  -- Ensure every auth.users row has a public.profiles row
  INSERT INTO public.profiles (id, email, name, phone, last_login_at, created_at)
  SELECT
    au.id,
    lower(COALESCE(au.email, '')),
    COALESCE(
      NULLIF(au.raw_user_meta_data ->> 'name', ''),
      NULLIF(au.raw_user_meta_data ->> 'full_name', ''),
      split_part(COALESCE(au.email, 'user'), '@', 1)
    ),
    COALESCE(NULLIF(au.raw_user_meta_data ->> 'phone', ''), COALESCE(au.phone, '')),
    au.last_sign_in_at,
    COALESCE(au.created_at, now())
  FROM auth.users au
  WHERE au.email IS NOT NULL AND length(trim(au.email)) > 0
  ON CONFLICT (id) DO NOTHING;

  -- Ensure admin@blendsy.in has super_admin role in public.user_roles
  INSERT INTO public.user_roles (user_id, role)
  SELECT au.id, 'super_admin'
  FROM auth.users au
  WHERE lower(COALESCE(au.email, '')) = 'admin@blendsy.in'
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Ensure every auth user has at least default customer role if no role exists
  INSERT INTO public.user_roles (user_id, role)
  SELECT au.id, 'customer'
  FROM auth.users au
  WHERE NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = au.id)
  ON CONFLICT (user_id, role) DO NOTHING;

  PERFORM set_config('blendsy.skip_profile_outbox', 'off', true);

  -- Enqueue a fresh USER_UPSERT for every current user so Users_Activity is 100% up-to-date
  INSERT INTO public.user_sheet_outbox (user_id, event_type, payload)
  SELECT
    au.id,
    'USER_UPSERT',
    public.build_user_sheet_payload(au.id)
  FROM auth.users au
  WHERE public.build_user_sheet_payload(au.id) IS NOT NULL;
END;
$$;

NOTIFY pgrst, 'reload schema';
