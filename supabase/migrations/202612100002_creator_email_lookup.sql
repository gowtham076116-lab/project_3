-- =============================================================================
-- Migration: 202612100002_creator_email_lookup.sql
-- Purpose: Permanently tie Creator Studio access to the registered email ID in
--          public.creators with a case-insensitive unique email index and
--          owner RLS policies matching auth.uid() = user_id OR lower(email).
-- =============================================================================

-- 1. Normalize stored creator emails & enforce case-insensitive uniqueness
UPDATE public.creators
SET email = LOWER(BTRIM(email))
WHERE email <> LOWER(BTRIM(email));

CREATE UNIQUE INDEX IF NOT EXISTS idx_creators_lower_email_unique
  ON public.creators (LOWER(email))
  WHERE email <> '';

-- 2. RLS Policies on public.creators matching user_id OR JWT email (case-insensitive)
DROP POLICY IF EXISTS creators_select ON public.creators;
CREATE POLICY creators_select ON public.creators FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      COALESCE(auth.jwt() ->> 'email', '') <> ''
      AND LOWER(email) = LOWER(auth.jwt() ->> 'email')
    )
    OR public.has_staff_perm('recipes', 'view')
  );

DROP POLICY IF EXISTS creators_insert_own ON public.creators;
CREATE POLICY creators_insert_own ON public.creators FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      COALESCE(auth.jwt() ->> 'email', '') = ''
      OR LOWER(email) = LOWER(auth.jwt() ->> 'email')
    )
  );

DROP POLICY IF EXISTS creators_update_own ON public.creators;
CREATE POLICY creators_update_own ON public.creators FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      COALESCE(auth.jwt() ->> 'email', '') <> ''
      AND LOWER(email) = LOWER(auth.jwt() ->> 'email')
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND (
      COALESCE(auth.jwt() ->> 'email', '') = ''
      OR LOWER(email) = LOWER(auth.jwt() ->> 'email')
    )
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.creators TO authenticated;

-- 3. Update register_self_as_creator RPC to match existing creator by user_id OR lower(email)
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
  v_existing_id UUID;
  v_existing_handle TEXT;
  v_avatar TEXT;
  v_creator public.creators;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register as a creator.';
  END IF;

  SELECT LOWER(BTRIM(COALESCE(u.email, p.email, '')))
    INTO v_email
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE u.id = v_uid;

  v_clean_name := NULLIF(BTRIM(COALESCE(p_name, '')), '');
  IF v_clean_name IS NULL THEN
    RAISE EXCEPTION 'Creator name is required.';
  END IF;

  -- Check if this user_id or email already has a creators row
  SELECT c.id, c.handle
    INTO v_existing_id, v_existing_handle
  FROM public.creators c
  WHERE c.user_id = v_uid
     OR (v_email <> '' AND LOWER(c.email) = v_email)
  ORDER BY (c.user_id = v_uid) DESC
  LIMIT 1;

  IF v_existing_handle IS NOT NULL AND LENGTH(v_existing_handle) >= 3 THEN
    v_final_handle := v_existing_handle;
  ELSE
    v_base_handle := REGEXP_REPLACE(LOWER(COALESCE(NULLIF(BTRIM(p_handle), ''), v_clean_name)), '[^a-z0-9._]+', '.', 'g');
    v_base_handle := REGEXP_REPLACE(v_base_handle, '^\.+|\.+$', '', 'g');
    IF LENGTH(v_base_handle) < 2 THEN
      v_base_handle := 'creator.' || SUBSTRING(REPLACE(v_uid::TEXT, '-', '') FROM 1 FOR 6);
    END IF;
    v_final_handle := '@' || LTRIM(v_base_handle, '@');

    IF EXISTS (
      SELECT 1 FROM public.creators c
      WHERE LOWER(c.handle) = LOWER(v_final_handle)
        AND c.id IS DISTINCT FROM v_existing_id
    ) THEN
      v_final_handle := v_final_handle || '.' || SUBSTRING(REPLACE(v_uid::TEXT, '-', '') FROM 1 FOR 6);
    END IF;
  END IF;

  v_avatar := COALESCE(NULLIF(BTRIM(p_avatar_url), ''), '/products/image-10.jpg');
  IF LENGTH(v_avatar) > 200000 THEN
    v_avatar := '/products/image-10.jpg';
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.creators
    SET
      user_id = v_uid,
      name = LEFT(v_clean_name, 120),
      email = v_email,
      avatar_url = v_avatar,
      speciality = LEFT(COALESCE(p_speciality, ''), 160),
      location = LEFT(COALESCE(p_location, ''), 120),
      bio = LEFT(COALESCE(p_bio, ''), 1000),
      social_links = LEFT(COALESCE(p_social_links, ''), 400),
      verified_email = TRUE,
      approval_status = 'approved',
      account_status = 'active',
      invitation_status = 'accepted',
      updated_at = now()
    WHERE id = v_existing_id
    RETURNING * INTO v_creator;
  ELSE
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
      v_email,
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
    RETURNING * INTO v_creator;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, 'creator')
  ON CONFLICT (user_id, role) DO NOTHING;

  PERFORM public.log_user_sheet_event('USER_UPSERT', v_uid);

  RETURN v_creator;
END;
$$;

REVOKE ALL ON FUNCTION public.register_self_as_creator(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_self_as_creator(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
