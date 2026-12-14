import {
  STORAGE_BUCKETS,
  buildBatchCoaPath,
  buildOrderInvoicePath,
  buildProductGalleryPath,
  buildProductPrimaryPath,
  buildUserAvatarPath,
  buildUserDocumentPath,
  extractFileExtension,
  getInvoiceSignedUrl,
  resolveMediaUrl,
  uploadCoaDocument,
  uploadInvoicePdf,
  uploadProductGalleryImage,
  uploadProductImage,
  uploadStorageAsset,
  uploadUserAvatar,
  uploadUserDocument,
} from '../services/storageService';
import { triggerSheetsSync } from '../services/sheetsSyncService';
import {
  getSupabaseAccessToken,
  invokeEdgeFunction,
  isSupabaseConfigured,
  supabase,
} from '../services/supabaseClient';

const SHEETS_SYNC_PATH_RE = /^\/api\/admin\/(products|orders|inventory|customers|auth\/)/i;
const ADMIN_BI_PATH_RE = /^\/(dashboard|bi|analytics\/full|reports\/|search)/i;
const ADMIN_GET_CACHE = new Map();
const ADMIN_INFLIGHT_GET = new Map();
const ADMIN_CACHE_TTL_MS = 20_000;

export function clearAdminReadCache() {
  ADMIN_GET_CACHE.clear();
}

export async function fetchSupabaseCustomers() {
  if (!isSupabaseConfigured() || !supabase) {
    return adminFetch('/api/admin/customers');
  }
  const token = await getSupabaseAccessToken();
  if (token) {
    try {
      const data = await invokeEdgeFunction('admin-ops/customers', { method: 'GET', token });
      if (Array.isArray(data?.customers)) {
        return { customers: data.customers };
      }
    } catch {
      // Fall through to direct RLS query
    }
  }
  const [{ data: profiles, error: profErr }, { data: orders }] = await Promise.all([
    supabase.from('profiles').select('*').eq('is_staff', false).order('created_at', { ascending: false }),
    supabase.from('orders').select('user_id, total, payment_status'),
  ]);
  if (profErr) throw new Error(profErr.message || 'Unable to load customers from Supabase.');
  const stats = new Map();
  for (const o of orders || []) {
    const cur = stats.get(o.user_id) || { count: 0, spent: 0 };
    cur.count += 1;
    if (o.payment_status === 'Paid' || o.payment_status === 'COD_Pending') {
      cur.spent += Number(o.total || 0);
    }
    stats.set(o.user_id, cur);
  }
  return {
    customers: (profiles || []).map((p) => {
      const s = stats.get(p.id) || { count: 0, spent: 0 };
      return { ...p, total_orders: s.count, total_spending: Number(s.spent.toFixed(2)) };
    }),
  };
}

export async function updateSupabaseCustomerStatus(customerId, status) {
  if (!isSupabaseConfigured() || !supabase) {
    return adminFetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
      method: 'PATCH',
      body: { status },
    });
  }
  const token = await getSupabaseAccessToken();
  const data = await invokeEdgeFunction(`admin-ops/customers/${encodeURIComponent(customerId)}`, {
    method: 'PATCH',
    token,
    body: { status },
  });
  triggerSheetsSync('customer_status_updated');
  return data;
}

export async function adminFetch(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const cleanPath = String(path || '');

  if (isSupabaseConfigured() && supabase && cleanPath.startsWith('/api/admin')) {
    const token = await getSupabaseAccessToken();

    if (cleanPath === '/api/admin/auth/me' && method === 'GET') {
      if (!token) throw new Error('Admin sign-in required.');
      const { data: { user } } = await supabase.auth.getUser(token);
      if (!user) throw new Error('Invalid or expired session.');
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      const { data: roles } = await supabase.from('user_roles').select('role').eq('user_id', user.id);
      return {
        user: {
          id: user.id,
          email: user.email,
          name: profile?.name || user.user_metadata?.name || 'Admin',
          role: roles?.[0]?.role || (profile?.is_staff ? 'admin' : 'customer'),
          is_staff: Boolean(profile?.is_staff || roles?.length),
        },
      };
    }

    if (cleanPath === '/api/admin/auth/logout' && method === 'POST') {
      ADMIN_GET_CACHE.clear();
      await supabase.auth.signOut();
      return { ok: true };
    }

    if (cleanPath === '/api/admin/auth/change-password' && method === 'POST') {
      const bodyObj = typeof options.body === 'string' ? JSON.parse(options.body) : options.body || {};
      const newPassword = bodyObj.newPassword || bodyObj.password;
      if (!newPassword) throw new Error('New password is required.');
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    if (cleanPath === '/api/admin/customers' && method === 'GET') {
      return fetchSupabaseCustomers();
    }

    const subRoute = cleanPath.slice('/api/admin'.length) || '/';

    if ((subRoute === '/content/calendar' || subRoute === '/content/media') && method === 'GET') {
      return { items: [], media: [], calendar: [] };
    }

    const targetFn = ADMIN_BI_PATH_RE.test(subRoute) ? 'admin-bi' : 'admin-ops';
    let bodyObj = options.body
      ? typeof options.body === 'string'
        ? JSON.parse(options.body)
        : options.body
      : undefined;

    if (bodyObj && method !== 'GET' && method !== 'HEAD') {
      if (/^\/orders\/[^/]+$/.test(subRoute)) {
        const rawPay = bodyObj.payment_status ?? bodyObj.paymentStatus;
        const payMap = {
          Successful: 'Paid',
          'Sandbox Verified': 'Paid',
          COD: 'COD_Pending',
          'Pending Verification': 'Pending',
        };
        const normalizedPay = rawPay !== undefined ? (payMap[rawPay] || rawPay) : undefined;
        bodyObj = {
          ...bodyObj,
          fulfilment_status: bodyObj.fulfilment_status ?? bodyObj.fulfilmentStatus,
          ...(normalizedPay ? { payment_status: normalizedPay } : {}),
          awb_number: bodyObj.awb_number ?? bodyObj.awbNumber,
          estimated_delivery: bodyObj.estimated_delivery ?? bodyObj.estimatedDelivery,
          internal_notes: bodyObj.internal_notes ?? bodyObj.internalNotes,
        };
      } else if (/^\/products(\/\d+)?$/.test(subRoute)) {
        bodyObj = {
          ...bodyObj,
          wholesale_price: bodyObj.wholesale_price ?? bodyObj.wholesalePrice,
          moq_kg: bodyObj.moq_kg ?? bodyObj.moqKg,
          stock_qty: bodyObj.stock_qty ?? bodyObj.stockQty,
          min_stock_level: bodyObj.min_stock_level ?? bodyObj.minStockLevel,
          source_type: bodyObj.source_type ?? bodyObj.sourceType,
          creator_name: bodyObj.creator_name ?? bodyObj.creatorName,
          seo_title: bodyObj.seo_title ?? bodyObj.seoTitle,
          seo_description: bodyObj.seo_description ?? bodyObj.seoDescription,
        };
      } else if (/^\/b2b\/businesses\/[^/]+$/.test(subRoute)) {
        bodyObj = {
          ...bodyObj,
          kyc_status: bodyObj.kyc_status ?? bodyObj.kycStatus,
        };
      } else if (/^\/b2b\/requests\/[^/]+$/.test(subRoute)) {
        bodyObj = {
          ...bodyObj,
          quoted_rate: bodyObj.quoted_rate ?? bodyObj.quotedRate,
          quoted_amount: bodyObj.quoted_amount ?? bodyObj.quotedAmount,
        };
      } else if (/^\/creators\/[^/]+$/.test(subRoute) && !subRoute.includes('/submissions/')) {
        bodyObj = {
          ...bodyObj,
          approval_status: bodyObj.approval_status ?? bodyObj.approvalStatus,
          account_status: bodyObj.account_status ?? bodyObj.accountStatus,
        };
      }
    }

    const isCacheableGet = method === 'GET' && !subRoute.startsWith('/search');
    const cacheKey = isCacheableGet ? `${targetFn}${subRoute}` : '';

    if (isCacheableGet) {
      const hit = ADMIN_GET_CACHE.get(cacheKey);
      if (hit && Date.now() - hit.ts < ADMIN_CACHE_TTL_MS) {
        return hit.data;
      }
      if (ADMIN_INFLIGHT_GET.has(cacheKey)) {
        return ADMIN_INFLIGHT_GET.get(cacheKey);
      }
    } else if (method !== 'GET' && method !== 'HEAD') {
      ADMIN_GET_CACHE.clear();
    }

    const execFetch = async () => {
      const data = await invokeEdgeFunction(`${targetFn}${subRoute}`, {
        method,
        token: token || undefined,
        body: method === 'GET' || method === 'HEAD' ? undefined : bodyObj,
      });

      if (method === 'GET' && subRoute.startsWith('/orders') && Array.isArray(data?.orders)) {
        data.orders = data.orders.map((o) => ({
          ...o,
          items: Array.isArray(o.items) ? o.items : Array.isArray(o.order_items) ? o.order_items : [],
          delivery: o.delivery || o.delivery_address || {},
        }));
      }

      if (method === 'GET' && subRoute.startsWith('/products') && Array.isArray(data?.products)) {
        data.products = data.products.map((p) => ({
          ...p,
          price: Number(p.price ?? p.base_price ?? 0),
          image: p.image || p.primary_image_url || '/products/garam masala.png',
          wholesalePrice: Number(p.wholesalePrice ?? p.wholesale_price ?? 480),
          moqKg: Number(p.moqKg ?? p.moq_kg ?? 5),
          stockQty: Number(p.stockQty ?? p.stock_qty ?? 0),
          minStockLevel: Number(p.minStockLevel ?? p.min_stock_level ?? 10),
          packSizes: Array.isArray(p.packSizes) ? p.packSizes : Array.isArray(p.pack_sizes) ? p.pack_sizes : ['100 g', '250 g'],
          sourceType: p.sourceType || p.source_type || 'admin',
          creatorName: p.creatorName || p.creator_name || '',
          seoTitle: p.seoTitle || p.seo_title || '',
          seoDescription: p.seoDescription || p.seo_description || '',
        }));
      }

      if (method === 'GET' && subRoute.startsWith('/creators/overview') && Array.isArray(data?.creators)) {
        const subs = data.submissions || [];
        const comms = data.commissions || [];
        const evts = data.events || [];
        data.creatorDirectory = data.creators.map((c) => {
          const cSubs = subs.filter((s) => s.creator_id === c.id);
          const cComms = comms.filter((cm) => cm.creator_id === c.id);
          const cEvts = evts.filter((ev) => ev.creator_id === c.id);
          return {
            ...c,
            avatar: c.avatar_url || '/products/image-10.jpg',
            verifiedEmail: Boolean(c.verified_email),
            accountStatus: c.account_status || 'active',
            approvalStatus: c.approval_status || 'approved',
            invitationStatus: c.invitation_status || 'accepted',
            createdAt: c.created_at,
            publishedCount: cSubs.filter((s) => ['Published', 'Approved'].includes(s.status)).length,
            pendingCount: cSubs.filter((s) => ['Submitted', 'Under Review'].includes(s.status)).length,
            totalSales: cComms.reduce((s, cm) => s + Number(cm.gross_amount || 0), 0),
            views: cEvts.filter((e) => e.event_type === 'view').length,
          };
        });
      }

      if (method === 'GET' && subRoute.startsWith('/creators/submissions') && Array.isArray(data?.submissions)) {
        data.submissions = data.submissions.map((s) => ({
          ...s,
          creatorName: s.creatorName || s.creator_name || '',
          suggestedPrice: Number(s.suggestedPrice ?? s.suggested_price ?? 0),
          adminFeedback: s.adminFeedback || s.admin_feedback || '',
          rejectionReason: s.rejectionReason || s.rejection_reason || '',
          recipeSuggestions: s.recipeSuggestions || s.recipe_suggestions || [],
          creatorNotes: s.creatorNotes || s.creator_notes || '',
          videoUrl: s.videoUrl || s.video_url || '',
        }));
      }

      if (isCacheableGet) {
        ADMIN_GET_CACHE.set(cacheKey, { ts: Date.now(), data });
      }
      if (method !== 'GET' && method !== 'HEAD' && SHEETS_SYNC_PATH_RE.test(cleanPath)) {
        triggerSheetsSync(`admin_${method.toLowerCase()}`);
      }
      return data;
    };

    if (isCacheableGet) {
      const p = execFetch().finally(() => ADMIN_INFLIGHT_GET.delete(cacheKey));
      ADMIN_INFLIGHT_GET.set(cacheKey, p);
      return p;
    }
    return execFetch();
  }

  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  if (method !== 'GET' && method !== 'HEAD' && SHEETS_SYNC_PATH_RE.test(cleanPath)) {
    triggerSheetsSync(`admin_${method.toLowerCase()}`);
  }
  return data;
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadToLocalAdminFallback(file) {
  const dataUrl = await fileToDataUrl(file);
  return adminFetch('/api/admin/upload', {
    method: 'POST',
    body: { filename: file.name, dataUrl },
  });
}

export async function uploadAdminFile(file, options = {}) {
  return uploadStorageAsset(file, {
    bucket: options.bucket || STORAGE_BUCKETS.PRODUCT_IMAGES,
    folder: options.folder || 'products',
    userId: options.userId || '',
    path: options.path || '',
    upsert: options.upsert ?? true,
    signedUrlExpiresIn: options.signedUrlExpiresIn || 3600,
    localFallback: uploadToLocalAdminFallback,
  });
}

export {
  STORAGE_BUCKETS,
  buildBatchCoaPath,
  buildOrderInvoicePath,
  buildProductGalleryPath,
  buildProductPrimaryPath,
  buildUserAvatarPath,
  buildUserDocumentPath,
  extractFileExtension,
  getInvoiceSignedUrl,
  resolveMediaUrl,
  uploadCoaDocument,
  uploadInvoicePdf,
  uploadProductGalleryImage,
  uploadProductImage,
  uploadUserAvatar,
  uploadUserDocument,
};

export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
