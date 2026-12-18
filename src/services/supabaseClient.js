import { createClient } from '@supabase/supabase-js';
import { triggerSheetsSync } from './sheetsSyncService';

const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export function isSupabaseConfigured() {
  return Boolean(supabase && SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseUrl() {
  return SUPABASE_URL;
}

export function getSupabaseAnonKey() {
  return SUPABASE_ANON_KEY;
}

export async function getSupabaseAccessToken() {
  if (!supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch {
    return '';
  }
}

/**
 * Invokes a Supabase Edge Function with the active Supabase user JWT (or anon key).
 */
export async function invokeEdgeFunction(path, { method = 'GET', body, token } = {}) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Supabase is not configured.');
  }
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const accessToken = token || (await getSupabaseAccessToken()) || SUPABASE_ANON_KEY;

  const res = await fetch(`${SUPABASE_URL}/functions/v1/${cleanPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Edge Function request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Enqueues a Users_Activity outbox event via `public.log_user_sheet_event` RPC
 * (which also ensures `public.profiles` + `public.user_roles` are upserted)
 * and immediately fires a non-blocking `sheets-sync-worker` flush.
 */
export async function logUserSheetEvent(eventType, userId = null) {
  if (!supabase) {
    triggerSheetsSync(String(eventType || 'user_event').toLowerCase());
    return;
  }
  try {
    const rpcParams = { p_event_type: eventType };
    if (userId) rpcParams.p_user_id = userId;
    await supabase.rpc('log_user_sheet_event', rpcParams);
  } catch {
    // Non-blocking: never disrupt login/signup/logout UX
  } finally {
    triggerSheetsSync(String(eventType || 'user_event').toLowerCase());
  }
}

function mapCreatorRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    handle: row.handle,
    email: String(row.email || '').toLowerCase(),
    avatar: row.avatar_url || '/products/image-10.jpg',
    speciality: row.speciality || '',
    location: row.location || '',
    bio: row.bio || '',
    social: row.social_links || '',
    approvalStatus: row.approval_status === 'approved' ? 'Active Creator' : row.approval_status,
    isDemo: false,
  };
}

async function lookupActiveCreatorForAccount(uid, email) {
  if (!supabase || (!uid && !email)) return null;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cols =
    'id, user_id, name, handle, email, avatar_url, speciality, location, bio, social_links, approval_status, account_status';

  const [{ data: byUid }, { data: byEmail }] = await Promise.all([
    uid
      ? supabase
          .from('creators')
          .select(cols)
          .eq('user_id', uid)
          .eq('approval_status', 'approved')
          .eq('account_status', 'active')
          .maybeSingle()
      : Promise.resolve({ data: null }),
    cleanEmail
      ? supabase
          .from('creators')
          .select(cols)
          .ilike('email', cleanEmail)
          .eq('approval_status', 'approved')
          .eq('account_status', 'active')
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return byUid || byEmail || null;
}

let inflightHydrationKey = '';
let inflightHydrationPromise = null;

/**
 * Hydrates the authoritative session & role context using a fast single parallel
 * RLS query (profiles + user_roles + creators), falling back to auth-hooks/session
 * only when granular staff role permissions are needed.
 */
export async function hydrateSupabaseSession(explicitSession = null) {
  if (!supabase) return { authenticated: false };

  let session = explicitSession;
  if (!session) {
    const { data } = await supabase.auth.getSession();
    session = data?.session || null;
  }
  if (!session?.user?.id || !session?.access_token) {
    return { authenticated: false };
  }

  const uid = session.user.id;
  const email = String(session.user.email || '').trim().toLowerCase();
  const dedupKey = `${uid}:${session.access_token.slice(-16)}`;
  if (inflightHydrationPromise && inflightHydrationKey === dedupKey) {
    return inflightHydrationPromise;
  }

  const run = (async () => {
    const [{ data: profile }, { data: roleRows }, creatorRow] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', uid),
      lookupActiveCreatorForAccount(uid, email),
    ]);

    const baseRoles = (roleRows || []).map((r) => r.role).filter((r) => r !== 'creator');
    const isCreator = Boolean(creatorRow);
    const roles = isCreator ? Array.from(new Set([...baseRoles, 'creator'])) : baseRoles;
    const isSuperAdmin = roles.includes('super_admin') || roles.includes('admin') || email === 'connect.blendsy@gmail.com';
    const isStaff = (Boolean(profile?.is_staff) || roles.includes('staff')) && !isSuperAdmin;
    const isB2B = roles.includes('b2b');

    let permissions = {};
    if (isStaff) {
      try {
        const edgeData = await invokeEdgeFunction('auth-hooks/session', {
          method: 'GET',
          token: session.access_token,
        });
        if (edgeData?.user?.permissions) {
          permissions = edgeData.user.permissions;
        }
      } catch {
        // Fallback cleanly to custom_permissions on profile
        permissions = profile?.custom_permissions || {};
      }
    }

    const accountType = isSuperAdmin || isStaff ? 'admin' : isCreator ? 'creator' : isB2B ? 'b2b' : 'customer';
    const redirectTo =
      accountType === 'admin'
        ? isStaff
          ? '/admin/staff-dashboard'
          : '/admin/dashboard'
        : accountType === 'creator'
          ? '/creator'
          : '/';

    const userObj = {
      id: uid,
      email,
      name:
        profile?.name ||
        session.user.user_metadata?.full_name ||
        session.user.user_metadata?.name ||
        email.split('@')[0] ||
        'Blendsy Customer',
      phone: profile?.phone || session.user.user_metadata?.phone || '',
      phoneVerified: Boolean(profile?.phone_verified || session.user.user_metadata?.phone_verified),
      phone_verified: Boolean(profile?.phone_verified || session.user.user_metadata?.phone_verified),
      address: profile?.address || '',
      city: profile?.city || '',
      pin: profile?.pin || '',
      heatPreference: profile?.heat_preference || 'Medium',
      avatar: profile?.avatar_url || '',
      roles: roles.length ? roles : ['customer'],
      isSuperAdmin,
      isStaff,
      role: isSuperAdmin ? 'super_admin' : isStaff ? 'staff' : roles[0] || 'customer',
      permissions,
      isVerifiedCreator: isCreator,
      creatorId: creatorRow?.id || null,
      creatorProfile: isCreator ? mapCreatorRow(creatorRow) : null,
    };

    return {
      authenticated: true,
      accountType,
      redirectTo,
      user: userObj,
      admin: accountType === 'admin' ? userObj : null,
    };
  })();

  inflightHydrationKey = dedupKey;
  inflightHydrationPromise = run;
  try {
    return await run;
  } finally {
    if (inflightHydrationPromise === run) {
      inflightHydrationPromise = null;
      inflightHydrationKey = '';
    }
  }
}

/**
 * Places an authoritative order in Supabase via the `checkout-order/create` Edge Function
 * (creating rows in `public.orders` + `public.order_items`, firing `trg_orders_sheet_sync`,
 * and immediately triggering `sheets-sync-worker`).
 */
export async function createSupabaseOrder({
  channel = 'D2C',
  items = [],
  deliveryAddress = {},
  deliveryOption = 'standard',
  couponCode = '',
  paymentMethod = 'Cash on Delivery',
}) {
  const token = await getSupabaseAccessToken();
  if (!token) {
    throw new Error('Please sign in to your account before placing an order.');
  }

  const normalizedItems = (items || [])
    .map((it) => {
      if (it.customBlendId || it.custom_blend_id) {
        return {
          custom_blend_id: it.customBlendId || it.custom_blend_id,
          qty: Math.max(1, Number(it.qty || 1)),
        };
      }
      if (it.custom || String(it.id || '').startsWith('blend-')) {
        return {
          is_custom_blend: true,
          custom_blend_name: String(it.name || 'My Signature Masala'),
          total_grams: Math.max(25, Number(it.totalGrams || 100)),
          package_name: String(it.packageName || 'Signature Glass Jar'),
          composition: Array.isArray(it.ingredients) ? it.ingredients : [],
          qty: Math.max(1, Number(it.qty || 1)),
        };
      }
      if (it.b2bQuoteId || it.b2b_quote_id) {
        return {
          b2b_quote_id: it.b2bQuoteId || it.b2b_quote_id,
          qty: 1,
        };
      }
      return {
        product_id: Number(it.product_id || it.id),
        pack_label: String(it.packSize || it.pack_label || it.unit || '100 g'),
        qty: Math.max(1, Number(it.qty || 1)),
      };
    })
    .filter(
      (it) =>
        it.custom_blend_id ||
        it.is_custom_blend ||
        it.b2b_quote_id ||
        (Number.isFinite(it.product_id) && it.product_id > 0)
    );

  if (normalizedItems.length === 0) {
    throw new Error('No valid catalog items found in cart.');
  }

  const res = await invokeEdgeFunction('checkout-order/create', {
    method: 'POST',
    token,
    body: {
      channel: String(channel || 'D2C').toUpperCase(),
      items: normalizedItems,
      deliveryAddress,
      deliveryOption: String(deliveryOption || 'standard').toLowerCase(),
      couponCode: String(couponCode || ''),
      paymentMethod: String(paymentMethod || 'Cash on Delivery'),
      idempotencyKey:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });

  triggerSheetsSync('order_placed');
  return res;
}

/**
 * Fetches the authenticated customer's orders directly from Supabase.
 */
export async function fetchSupabaseCustomerOrders() {
  if (!supabase) return [];
  const token = await getSupabaseAccessToken();
  if (!token) return [];
  try {
    const res = await invokeEdgeFunction('checkout-order/orders', { method: 'GET', token });
    return res?.orders || [];
  } catch {
    const { data } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false })
      .limit(100);
    return data || [];
  }
}

/**
 * Logs USER_LOGOUT while the Supabase JWT is still valid, triggers sheets sync,
 * and signs out of Supabase Auth cleanly.
 */
export async function signOutSupabaseWithSync() {
  if (!supabase) {
    triggerSheetsSync('user_logout');
    return;
  }
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.user?.id) {
      await supabase.rpc('log_user_sheet_event', { p_event_type: 'USER_LOGOUT' });
    }
  } catch {
    // ignore RPC errors on expired sessions
  } finally {
    triggerSheetsSync('user_logout');
  }
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore signOut errors when no Supabase session is active
  }
}

if (supabase && typeof window !== 'undefined') {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
      const uid = session?.user?.id || null;
      Promise.resolve(
        supabase.rpc('log_user_sheet_event', {
          p_event_type: 'USER_LOGIN',
          ...(uid ? { p_user_id: uid } : {}),
        })
      )
        .catch(() => {})
        .finally(() => {
          triggerSheetsSync(`supabase_auth_${event.toLowerCase()}`);
        });
    } else if (event === 'SIGNED_OUT') {
      triggerSheetsSync('supabase_auth_signed_out');
    }
  });
}
