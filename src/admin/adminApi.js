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
        const creatorsList = data.creators || [];
        const subs = data.submissions || [];
        const comms = data.commissions || [];
        const evts = data.events || [];
        const creatorDirectory = creatorsList.map((c) => {
          const cSubs = subs.filter((s) => s.creator_id === c.id);
          const cComms = comms.filter((cm) => cm.creator_id === c.id);
          const cEvts = evts.filter((ev) => ev.creator_id === c.id);
          const accountStatus = String(c.account_status || 'active').toLowerCase();
          const approvalStatus = String(c.approval_status || 'approved').toLowerCase();
          return {
            ...c,
            avatar: c.avatar_url || '/products/image-10.jpg',
            verifiedEmail: c.verified_email != null ? Boolean(c.verified_email) : Boolean(c.email),
            accountStatus,
            approvalStatus,
            invitationStatus: c.invitation_status || 'accepted',
            createdAt: c.created_at,
            lastLoginAt: c.last_login_at || null,
            submissionsCount: cSubs.length,
            publishedCount: cSubs.filter((s) => ['Published', 'Approved'].includes(s.status)).length,
            pendingCount: cSubs.filter((s) => ['Submitted', 'Under Review'].includes(s.status)).length,
            totalSales: cComms.reduce((sum, cm) => sum + Number(cm.gross_amount || 0), 0),
            totalCommission: cComms.reduce((sum, cm) => sum + Number(cm.commission_amount || 0), 0),
            views: cEvts.filter((e) => e.event_type === 'view').length,
          };
        });
        data.creatorDirectory = creatorDirectory;

        if (!data.kpis) {
          const totalCreators = creatorDirectory.length;
          const activeCreators = creatorDirectory.filter(
            (c) => c.accountStatus === 'active' && c.approvalStatus === 'approved'
          ).length;
          const newApplications = creatorDirectory.filter((c) => c.approvalStatus === 'pending').length;
          const pendingSubmissions = subs.filter((s) => ['Submitted', 'Under Review'].includes(s.status)).length;
          const approvedProducts = subs.filter((s) => ['Approved', 'Published'].includes(s.status)).length;
          const publishedProducts = subs.filter((s) => s.status === 'Published').length;
          const totalCreatorSales = comms.reduce((sum, cm) => sum + Number(cm.gross_amount || 0), 0);
          const totalCommissions = comms.reduce((sum, cm) => sum + Number(cm.commission_amount || 0), 0);

          data.kpis = {
            totalCreators,
            activeCreators,
            newApplications,
            pendingSubmissions,
            approvedProducts,
            publishedProducts,
            totalCreatorSales,
            totalCommissions,
            revenueGrowthPct: 0,
          };
        }

        if (!data.topCreators) {
          data.topCreators = [...creatorDirectory]
            .sort((a, b) => (b.totalSales - a.totalSales) || (b.publishedCount - a.publishedCount) || (b.views - a.views))
            .slice(0, 5);
        }

        if (!data.charts) {
          const now = new Date();
          const months = [];
          for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const label = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
            months.push({ key, month: label, sales: 0, submissions: 0, registrations: 0 });
          }
          const monthMap = new Map(months.map((m) => [m.key, m]));
          creatorDirectory.forEach((c) => {
            const k = String(c.createdAt || '').slice(0, 7);
            if (monthMap.has(k)) monthMap.get(k).registrations += 1;
          });
          subs.forEach((s) => {
            const k = String(s.created_at || '').slice(0, 7);
            if (monthMap.has(k)) monthMap.get(k).submissions += 1;
          });
          comms.forEach((cm) => {
            const k = String(cm.created_at || '').slice(0, 7);
            if (monthMap.has(k)) monthMap.get(k).sales += Number(cm.gross_amount || 0);
          });

          const statuses = ['Draft', 'Submitted', 'Under Review', 'Changes Requested', 'Approved', 'Published', 'Rejected'];
          data.charts = {
            monthlyTrend: months.map(({ month, sales, submissions: subCnt, registrations }) => ({
              month,
              sales,
              submissions: subCnt,
              registrations,
            })),
            statusBreakdown: statuses.map((st) => ({
              status: st,
              count: subs.filter((s) => s.status === st).length,
            })),
          };
        }

        if (!data.topCreatorProducts) {
          const productStats = subs
            .filter((s) => ['Published', 'Approved'].includes(s.status))
            .map((s) => {
              const pEvts = evts.filter((e) => e.submission_id === s.id || (s.published_product_id && e.product_id === s.published_product_id));
              const views = pEvts.filter((e) => e.event_type === 'view').length;
              const addToCarts = pEvts.filter((e) => e.event_type === 'add_to_cart').length;
              const sales = pEvts.filter((e) => e.event_type === 'purchase').length;
              const revenue = comms
                .filter((cm) => cm.product_id && cm.product_id === s.published_product_id)
                .reduce((sum, cm) => sum + Number(cm.gross_amount || 0), 0);
              return {
                id: s.id,
                name: s.name,
                creatorName: s.creator_name || '',
                views,
                addToCarts,
                sales,
                revenue,
                conversionRate: views > 0 ? Number(((sales / views) * 100).toFixed(1)) : 0,
              };
            })
            .sort((a, b) => (b.revenue - a.revenue) || (b.views - a.views));

          data.topCreatorProducts = productStats.slice(0, 5);
          if (!data.platformAnalytics) {
            const totalViews = evts.filter((e) => e.event_type === 'view').length;
            const totalCarts = evts.filter((e) => e.event_type === 'add_to_cart').length;
            const totalPurchases = evts.filter((e) => e.event_type === 'purchase').length;
            data.platformAnalytics = {
              overview: {
                totalViews,
                totalAddToCarts: totalCarts,
                totalPurchases,
                conversionRate: totalViews > 0 ? Number(((totalPurchases / totalViews) * 100).toFixed(1)) : 0,
              },
              funnel: [
                { stage: 'Views', count: totalViews },
                { stage: 'Add to Cart', count: totalCarts },
                { stage: 'Purchases', count: totalPurchases },
              ],
              commissions: {
                totalGross: data.kpis.totalCreatorSales,
                totalCommission: data.kpis.totalCommissions,
              },
              products: productStats,
            };
          }
        }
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
