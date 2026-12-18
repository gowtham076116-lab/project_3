// Supabase Edge Function: auth-hooks
// Session hydration (roles, staff RBAC, creator status, B2B KYC), safe profile updates,
// staff Employee-ID resolution, and login audit logging.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient, recordAuditLog } from '../_shared/authGuard.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/auth-hooks');
  return idx >= 0 ? url.pathname.slice(idx + '/auth-hooks'.length) || '/' : url.pathname;
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  try {
    const service = getServiceClient();
    const path = subpath(req);
    const method = req.method;

    // 1. POST /resolve-employee-id — Maps staff Employee ID (e.g., EMP-2026-001) to login email
    if (path === '/resolve-employee-id' && method === 'POST') {
      const body = await req.json();
      const identifier = String(body.identifier || '').trim();
      if (!identifier) return jsonErr(req, 400, 'Identifier is required.');
      if (identifier.includes('@')) {
        return jsonOk(req, { email: identifier.toLowerCase() });
      }
      const { data: staff } = await service
        .from('profiles')
        .select('email')
        .eq('employee_id', identifier.toUpperCase())
        .eq('is_staff', true)
        .eq('status', 'active')
        .maybeSingle();

      if (!staff) return jsonErr(req, 404, 'Staff identifier not found.');
      return jsonOk(req, { email: staff.email });
    }

    // 1b. POST /mobile-otp-login — Passwordless mobile OTP sign-in (issues real Supabase magiclink token_hash)
    if (path === '/mobile-otp-login' && method === 'POST') {
      const body = await req.json();
      const rawPhone = String(body.phone || '').replace(/\D/g, '');
      const cleanPhone = rawPhone.length >= 10 ? rawPhone.slice(-10) : rawPhone;
      const otp = String(body.otp || '').replace(/\D/g, '');

      if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        return jsonErr(req, 400, 'Enter a valid 10-digit Indian mobile number.');
      }
      if (otp !== '123456') {
        return jsonErr(req, 400, 'Invalid OTP. Please enter 123456 for demo verification.');
      }

      const { data: candidates, error: candErr } = await service
        .from('profiles')
        .select('id, email, phone, status')
        .eq('status', 'active')
        .ilike('phone', `%${cleanPhone}%`)
        .limit(10);

      if (candErr) return jsonErr(req, 500, candErr.message);

      const matched = (candidates || []).find((p: { phone?: string }) => {
        const d = String(p.phone || '').replace(/\D/g, '');
        return d.slice(-10) === cleanPhone;
      });

      if (!matched?.email) {
        return jsonErr(
          req,
          404,
          `No Blendsy account found for +91 ${cleanPhone.slice(0, 5)}-${cleanPhone.slice(5)}. Please create an account first.`
        );
      }

      await service
        .from('profiles')
        .update({
          phone: cleanPhone,
          phone_verified: true,
          phone_verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', matched.id);

      const { data: linkData, error: linkErr } = await service.auth.admin.generateLink({
        type: 'magiclink',
        email: String(matched.email).trim().toLowerCase(),
      });

      const tokenHash = linkData?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        return jsonErr(req, 500, linkErr?.message || 'Unable to issue mobile login session.');
      }

      return jsonOk(req, {
        ok: true,
        email: String(matched.email).trim().toLowerCase(),
        token_hash: tokenHash,
        phone: cleanPhone,
      });
    }

    const ctx = await getAuthContext(req, service);
    if (!ctx) return jsonErr(req, 401, 'Authentication required.');

    // 2. GET /session — Authoritative hydrated identity & role context
    if (path === '/session' && method === 'GET') {
      const accountType = ctx.isSuperAdmin || ctx.isStaff
        ? 'admin'
        : ctx.isVerifiedCreator
        ? 'creator'
        : ctx.roles.includes('b2b')
        ? 'b2b'
        : 'customer';

      const redirectTo =
        accountType === 'admin'
          ? ctx.profile.is_staff && !ctx.isSuperAdmin
            ? '/admin/staff-dashboard'
            : '/admin/dashboard'
          : accountType === 'creator'
          ? '/creator'
          : '/';

      return jsonOk(req, {
        authenticated: true,
        accountType,
        redirectTo,
        aal: ctx.aal,
        mfaRequired: (Deno.env.get('ENFORCE_ADMIN_MFA') || 'false').toLowerCase() === 'true' && accountType === 'admin' && ctx.aal !== 'aal2',
        user: {
          id: ctx.userId,
          email: ctx.email,
          name: ctx.profile.name,
          phone: ctx.profile.phone,
          address: ctx.profile.address,
          city: ctx.profile.city,
          pin: ctx.profile.pin,
          heatPreference: ctx.profile.heat_preference,
          avatar: ctx.profile.avatar_url,
          roles: ctx.roles,
          isSuperAdmin: ctx.isSuperAdmin,
          isStaff: Boolean(ctx.profile.is_staff) && !ctx.isSuperAdmin,
          employeeId: ctx.profile.employee_id || '',
          department: ctx.profile.department || '',
          designation: ctx.profile.designation || '',
          role: ctx.isSuperAdmin ? 'super_admin' : (ctx.profile.staff_roles as { name?: string } | null)?.name || ctx.roles[0] || 'customer',
          permissions: ctx.permissions,
          isVerifiedCreator: ctx.isVerifiedCreator,
          creatorId: ctx.creatorId,
          creatorProfile: ctx.creatorProfile,
          businessId: ctx.businessId,
          isApprovedB2B: ctx.isApprovedB2B,
        },
      });
    }

    // 3. PATCH /profile — Updates safe non-privileged profile fields only
    if (path === '/profile' && method === 'PATCH') {
      const body = await req.json();
      const safeUpdates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.name === 'string') safeUpdates.name = body.name.trim().slice(0, 120);
      if (typeof body.phone === 'string') safeUpdates.phone = body.phone.trim().slice(0, 30);
      if (typeof body.address === 'string') safeUpdates.address = body.address.trim().slice(0, 400);
      if (typeof body.city === 'string') safeUpdates.city = body.city.trim().slice(0, 80);
      if (typeof body.pin === 'string') safeUpdates.pin = body.pin.trim().slice(0, 16);
      if (typeof body.heatPreference === 'string') safeUpdates.heat_preference = body.heatPreference.trim().slice(0, 40);

      const { data: updated, error } = await service
        .from('profiles')
        .update(safeUpdates)
        .eq('id', ctx.userId)
        .select('id, email, name, phone, address, city, pin, heat_preference, avatar_url')
        .single();

      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { profile: updated });
    }

    // 4. POST /register-b2b — Upgrades a newly signed-up user to pending-KYC B2B business account
    if (path === '/register-b2b' && method === 'POST') {
      const body = await req.json();
      const companyName = String(body.companyName || '').trim();
      if (!companyName) return jsonErr(req, 400, 'Company name is required for B2B registration.');

      const { data: biz, error: bizErr } = await service
        .from('b2b_businesses')
        .upsert(
          {
            owner_user_id: ctx.userId,
            company_name: companyName,
            business_type: String(body.businessType || 'HoReCa / Foodservice'),
            contact_name: String(body.contactName || ctx.profile.name || ''),
            email: ctx.email,
            phone: String(body.phone || ctx.profile.phone || ''),
            gstin: String(body.gstin || '').trim().toUpperCase(),
            fssai: String(body.fssai || '').trim(),
            address: String(body.address || ''),
            kyc_status: 'pending',
          },
          { onConflict: 'owner_user_id' }
        )
        .select('*')
        .single();

      if (bizErr) return jsonErr(req, 400, bizErr.message);

      await service.from('user_roles').upsert({ user_id: ctx.userId, role: 'b2b' }, { onConflict: 'user_id,role' });
      await service.from('profiles').update({ business_id: biz.id }).eq('id', ctx.userId);

      return jsonOk(req, { business: biz }, 201);
    }

    // 5. POST /log-login — Records staff/admin login audit trail
    if (path === '/log-login' && method === 'POST') {
      const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
      const ua = req.headers.get('user-agent') || '';
      await service.from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', ctx.userId);
      if (ctx.isStaff) {
        await service.from('staff_login_history').insert({
          user_id: ctx.userId,
          email: ctx.email,
          employee_id: String(ctx.profile.employee_id || ''),
          ip,
          user_agent: ua.slice(0, 300),
          status: 'success',
        });
        await recordAuditLog(
          service,
          { userId: ctx.userId, email: ctx.email, role: ctx.roles.join(',') },
          'auth.staff_login',
          'session',
          ctx.userId,
          { aal: ctx.aal },
          req
        );
      }
      return jsonOk(req, { ok: true });
    }

    return jsonErr(req, 404, `Unknown auth-hooks route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
