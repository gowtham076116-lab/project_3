-- =============================================================================
-- Migration: 202612100001_creator_self_upsert_rls.sql
-- Purpose: Guarantee durable creator self-registration persistence in Supabase
--          across logout / re-login / fresh browsers via owner RLS policies on
--          public.creators and an atomic SECURITY DEFINER RPC.
-- =============================================================================

-- 1. Owner-scoped INSERT / UPDATE RLS policies on public.creators
DROP POLICY IF EXISTS creators_insert_own ON public.creators;
CREATE POLICY creators_insert_own ON public.creators FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS creators_update_own ON public.creators;
CREATE POLICY creators_update_own ON public.creators FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON TABLE public.creators TO authenticated;

-- 2. Atomic SECURITY DEFINER RPC for authenticated customers submitting Join as Creator
CREATE OR REPLACE FUNCTION public.register_self_as_creator(
  p_name TEXT,
  p_handle TEXT DEFAULT '',
  p_speciality TEXT DEFAULT '',
  p_location TEXT DEFAULT '',
  p_bio TEXT DEFAULT '',
  p_avatar_url TEXT DEFAULT '/products/image-10.jpg',
  p_social_links TEXT DEFAULT ''
)
RETURNS public.creators
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_clean_name TEXT;
  v_base_handle TEXT;
  v_final_handle TEXT;
  v_existing_handle TEXT;
  v_avatar TEXT;
  v_creator public.creators;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register as a creator.';
  END IF;

  SELECT COALESCE(p.email, u.email, '')
    INTO v_email
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE u.id = v_uid;

  v_clean_name := NULLIF(BTRIM(COALESCE(p_name, '')), '');
  IF v_clean_name IS NULL THEN
    RAISE EXCEPTION 'Creator name is required.';
  END IF;

  -- Preserve existing handle if this user already has a creators row
  SELECT c.handle INTO v_existing_handle
  FROM public.creators c
  WHERE c.user_id = v_uid;

  IF v_existing_handle IS NOT NULL AND LENGTH(v_existing_handle) >= 3 THEN
    v_final_handle := v_existing_handle;
  ELSE
    v_base_handle := REGEXP_REPLACE(LOWER(COALESCE(NULLIF(BTRIM(p_handle), ''), v_clean_name)), '[^a-z0-9._]+', '.', 'g');
    v_base_handle := REGEXP_REPLACE(v_base_handle, '^\.+|\.+$', '', 'g');
    IF LENGTH(v_base_handle) < 2 THEN
      v_base_handle := 'creator.' || SUBSTRING(REPLACE(v_uid::TEXT, '-', '') FROM 1 FOR 6);
    END IF;
    v_final_handle := '@' || LTRIM(v_base_handle, '@');

    -- Disambiguate if another creator already owns this handle
    IF EXISTS (
      SELECT 1 FROM public.creators c
      WHERE LOWER(c.handle) = LOWER(v_final_handle)
        AND c.user_id IS DISTINCT FROM v_uid
    ) THEN
      v_final_handle := v_final_handle || '.' || SUBSTRING(REPLACE(v_uid::TEXT, '-', '') FROM 1 FOR 6);
    END IF;
  END IF;

  -- Guard against huge inline data URLs
  v_avatar := COALESCE(NULLIF(BTRIM(p_avatar_url), ''), '/products/image-10.jpg');
  IF LENGTH(v_avatar) > 200000 THEN
    v_avatar := '/products/image-10.jpg';
  END IF;

  INSERT INTO public.creators (
    user_id,
    name,
    handle,
    email,
    avatar_url,
    speciality,
    location,
    bio,
    social_links,
    verified_email,
    approval_status,
    account_status,
    invitation_status,
    updated_at
  )
  VALUES (
    v_uid,
    LEFT(v_clean_name, 120),
    v_final_handle,
    LOWER(COALESCE(v_email, '')),
    v_avatar,
    LEFT(COALESCE(p_speciality, ''), 160),
    LEFT(COALESCE(p_location, ''), 120),
    LEFT(COALESCE(p_bio, ''), 1000),
    LEFT(COALESCE(p_social_links, ''), 400),
    TRUE,
    'approved',
    'active',
    'accepted',
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    name = EXCLUDED.name,
    email = EXCLUDED.email,
    avatar_url = EXCLUDED.avatar_url,
    speciality = EXCLUDED.speciality,
    location = EXCLUDED.location,
    bio = EXCLUDED.bio,
    social_links = EXCLUDED.social_links,
    verified_email = TRUE,
    approval_status = 'approved',
    account_status = 'active',
    invitation_status = 'accepted',
    updated_at = now()
  RETURNING * INTO v_creator;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, 'creator')
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Enqueue Users_Activity update so Google Sheets reflects the creator role
  PERFORM public.log_user_sheet_event('USER_UPSERT', v_uid);

  RETURN v_creator;
END;
$$;

REVOKE ALL ON FUNCTION public.register_self_as_creator(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_self_as_creator(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
