-- =============================================================================
-- Migration 202612110001: Update Admin Email to connect.blendsy@gmail.com
-- =============================================================================

-- 1. Update build_user_sheet_payload to recognize connect.blendsy@gmail.com as admin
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

  IF v_raw_role IN ('super_admin', 'admin') OR lower(COALESCE(v_email, '')) = 'connect.blendsy@gmail.com' THEN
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

-- 2. Sync existing profile row if still using admin@blendsy.in
UPDATE public.profiles
SET email = 'connect.blendsy@gmail.com',
    updated_at = now()
WHERE lower(email) = 'admin@blendsy.in';

-- 3. Ensure connect.blendsy@gmail.com holds super_admin role
INSERT INTO public.user_roles (user_id, role)
SELECT au.id, 'super_admin'
FROM auth.users au
WHERE lower(COALESCE(au.email, '')) = 'connect.blendsy@gmail.com'
ON CONFLICT (user_id, role) DO NOTHING;

-- 4. Update store_settings updated_by audit metadata cleanly
UPDATE public.store_settings
SET updated_by = 'connect.blendsy@gmail.com'
WHERE updated_by LIKE 'demo.qa.%' OR lower(updated_by) = 'admin@blendsy.in';
