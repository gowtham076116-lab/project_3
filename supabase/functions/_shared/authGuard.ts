// Supabase Clients, Auth Guard, RBAC & MFA Verification Helpers
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export function getServiceClient(): SupabaseClient {
  const url = (Deno.env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!url || !serviceKey) {
    throw new Error('Server configuration error: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.');
  }
  return createClient(url, serviceKey, {
    db: { schema: 'public' },
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Accept-Profile': 'public',
        'Content-Profile': 'public',
      },
    },
  });
}

export function getUserClient(req: Request): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const authHeader = req.headers.get('Authorization') || '';
  return createClient(url, anonKey, {
    global: { headers: authHeader ? { Authorization: authHeader } : {} },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface AuthContext {
  userId: string;
  email: string;
  aal: string;
  roles: string[];
  isSuperAdmin: boolean;
  isStaff: boolean;
  isVerifiedCreator: boolean;
  creatorId: string | null;
  creatorProfile: Record<string, unknown> | null;
  businessId: string | null;
  isApprovedB2B: boolean;
  profile: Record<string, unknown>;
  permissions: Record<string, Record<string, boolean>>;
}

function decodeJwtAal(req: Request): string {
  try {
    const auth = req.headers.get('Authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    const parts = token.split('.');
    if (parts.length !== 3) return 'aal1';
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(json);
    return String(payload.aal || 'aal1');
  } catch {
    return 'aal1';
  }
}

export async function getAuthContext(req: Request, service: SupabaseClient): Promise<AuthContext | null> {
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const { data: userRes, error } = await service.auth.getUser(token);
  if (error || !userRes?.user) return null;

  const user = userRes.user;
  const aal = decodeJwtAal(req);

  const userEmail = String(user.email || '').trim().toLowerCase();

  const [{ data: profile }, { data: roleRows }, { data: creatorByUid }, { data: creatorByEmail }, { data: business }] = await Promise.all([
    service
      .from('profiles')
      .select('*, staff_roles(id, name, permissions)')
      .eq('id', user.id)
      .maybeSingle(),
    service.from('user_roles').select('role').eq('user_id', user.id),
    service
      .from('creators')
      .select('id, user_id, name, handle, email, avatar_url, speciality, location, bio, social_links, approval_status, account_status')
      .eq('user_id', user.id)
      .maybeSingle(),
    userEmail
      ? service
          .from('creators')
          .select('id, user_id, name, handle, email, avatar_url, speciality, location, bio, social_links, approval_status, account_status')
          .ilike('email', userEmail)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    service
      .from('b2b_businesses')
      .select('id, kyc_status, account_status, pricing_tier')
      .eq('owner_user_id', user.id)
      .maybeSingle(),
  ]);

  if (!profile || profile.status === 'suspended') return null;

  const creator = creatorByUid || creatorByEmail || null;
  if (creator && !creator.user_id && creator.approval_status === 'approved' && creator.account_status === 'active') {
    await service.from('creators').update({ user_id: user.id }).eq('id', creator.id);
    creator.user_id = user.id;
  }

  const roles = (roleRows || []).map((r: { role: string }) => r.role);
  const isSuperAdmin = roles.includes('super_admin');
  const isStaff = Boolean(profile.is_staff) || roles.includes('staff') || isSuperAdmin;

  const rolePerms = (profile.staff_roles?.permissions || {}) as Record<string, Record<string, boolean>>;
  const customPerms = (profile.custom_permissions || {}) as Record<string, Record<string, boolean>>;
  const permissions: Record<string, Record<string, boolean>> = {};
  for (const mod of new Set([...Object.keys(rolePerms), ...Object.keys(customPerms)])) {
    permissions[mod] = { ...(rolePerms[mod] || {}), ...(customPerms[mod] || {}) };
  }

  const hasActiveCreatorRow = Boolean(
    creator && creator.approval_status === 'approved' && creator.account_status === 'active'
  );

  const isVerifiedCreator = hasActiveCreatorRow;
  const effectiveRoles = hasActiveCreatorRow
    ? Array.from(new Set([...roles, 'creator']))
    : roles.filter((r: string) => r !== 'creator');

  const isApprovedB2B =
    effectiveRoles.includes('b2b') &&
    business?.kyc_status === 'approved' &&
    business?.account_status === 'active';

  return {
    userId: user.id,
    email: String(user.email || profile.email || '').toLowerCase(),
    aal,
    roles: effectiveRoles,
    isSuperAdmin,
    isStaff,
    isVerifiedCreator,
    creatorId: hasActiveCreatorRow ? creator?.id || null : null,
    creatorProfile: hasActiveCreatorRow && creator
      ? {
          id: creator.id,
          userId: creator.user_id || user.id,
          name: creator.name,
          handle: creator.handle,
          email: String(creator.email || userEmail).toLowerCase(),
          avatar: creator.avatar_url || '/products/image-10.jpg',
          speciality: creator.speciality || '',
          location: creator.location || '',
          bio: creator.bio || '',
          social: creator.social_links || '',
          approvalStatus: 'Active Creator',
          isDemo: false,
        }
      : null,
    businessId: business?.id || null,
    isApprovedB2B,
    profile,
    permissions,
  };
}

export function hasStaffPermission(ctx: AuthContext | null, moduleKey: string, action = 'view'): boolean {
  if (!ctx || !ctx.isStaff) return false;
  if (ctx.isSuperAdmin) return true;
  return Boolean(ctx.permissions?.[moduleKey]?.[action]);
}

export function checkAdminMfa(ctx: AuthContext): { ok: boolean; error?: string } {
  const enforce = (Deno.env.get('ENFORCE_ADMIN_MFA') || 'false').toLowerCase() === 'true';
  if (!enforce) return { ok: true };
  if (ctx.aal !== 'aal2') {
    return { ok: false, error: 'Multi-factor authentication (TOTP MFA) is required for admin operations.' };
  }
  return { ok: true };
}

export async function recordAuditLog(
  service: SupabaseClient,
  ctx: { userId?: string | null; email: string; role?: string },
  action: string,
  entityType: string,
  entityId: string | number = '',
  details: Record<string, unknown> = {},
  req?: Request
): Promise<void> {
  try {
    const ip = req?.headers.get('cf-connecting-ip') || req?.headers.get('x-forwarded-for') || '';
    await service.from('audit_logs').insert({
      actor_id: ctx.userId || null,
      actor_email: ctx.email,
      actor_role: ctx.role || '',
      action,
      entity_type: entityType,
      entity_id: String(entityId || ''),
      details,
      ip,
    });
  } catch {
    // Audit logging never crashes primary response
  }
}
