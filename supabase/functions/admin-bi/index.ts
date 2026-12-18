// Supabase Edge Function: admin-bi
// Serves Executive Command Centre, Daily Sales, Revenue Analytics, Product Performance,
// Customer Intelligence, Global Admin Search, and Reports directly from Supabase Postgres.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient, hasStaffPermission } from '../_shared/authGuard.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/admin-bi');
  return idx >= 0 ? url.pathname.slice(idx + '/admin-bi'.length) || '/' : url.pathname;
}

function pctChange(curr: number, prev: number): number | null {
  if (!prev) return curr > 0 ? 100 : null;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function formatDayLabel(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  try {
    const service = getServiceClient();
    const ctx = await getAuthContext(req, service);
    if (!ctx || !ctx.isStaff) return jsonErr(req, 403, 'Staff/Admin authentication required.');

    const path = subpath(req);
    const method = req.method;
    const url = new URL(req.url);

    // 1. GET /search?q=... — Global Admin Search
    if (path === '/search' && method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim();
      if (!q) return jsonOk(req, { products: [], orders: [], customers: [], businesses: [] });
      const like = `%${q}%`;

      const [prods, ords, custs, biz] = await Promise.all([
        hasStaffPermission(ctx, 'products', 'view')
          ? service.from('products').select('id, sku, name, kind, base_price').or(`name.ilike.${like},sku.ilike.${like}`).limit(8)
          : Promise.resolve({ data: [] }),
        hasStaffPermission(ctx, 'orders', 'view')
          ? service.from('orders').select('id, customer_name, customer_email, total, fulfilment_status').or(`id.ilike.${like},customer_name.ilike.${like},customer_email.ilike.${like}`).limit(8)
          : Promise.resolve({ data: [] }),
        hasStaffPermission(ctx, 'customers', 'view')
          ? service.from('profiles').select('id, name, email, phone').eq('is_staff', false).or(`name.ilike.${like},email.ilike.${like}`).limit(8)
          : Promise.resolve({ data: [] }),
        hasStaffPermission(ctx, 'customers', 'view')
          ? service.from('b2b_businesses').select('id, company_name, email, kyc_status').or(`company_name.ilike.${like},email.ilike.${like}`).limit(8)
          : Promise.resolve({ data: [] }),
      ]);

      return jsonOk(req, {
        products: prods.data || [],
        orders: ords.data || [],
        customers: custs.data || [],
        businesses: biz.data || [],
      });
    }

    // 2. GET /dashboard | /bi | /analytics/full
    if ((path === '/dashboard' || path === '/bi' || path === '/analytics/full') && method === 'GET') {
      const allowed =
        hasStaffPermission(ctx, 'dashboard', 'view') ||
        hasStaffPermission(ctx, 'analytics', 'view') ||
        hasStaffPermission(ctx, 'sales', 'view');
      if (!allowed) return jsonErr(req, 403, 'Missing analytics/dashboard view permission.');

      const preset = (url.searchParams.get('preset') || url.searchParams.get('range') || '30d').toLowerCase();
      const channel = (url.searchParams.get('channel') || 'ALL').toUpperCase();
      const now = new Date();
      const todayYmd = now.toISOString().slice(0, 10);
      const yestYmd = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);

      let startYmd = todayYmd;
      let endYmd = todayYmd;
      let days = 30;
      const isAllTime = preset === 'all';

      if (preset === 'today') {
        startYmd = todayYmd;
        endYmd = todayYmd;
        days = 1;
      } else if (preset === 'yesterday') {
        startYmd = yestYmd;
        endYmd = yestYmd;
        days = 1;
      } else if (preset === '7d') {
        days = 7;
        startYmd = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
        endYmd = todayYmd;
      } else if (preset === 'this_month') {
        const firstOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        startYmd = firstOfMonth.toISOString().slice(0, 10);
        endYmd = todayYmd;
        days = Math.max(1, Math.round((now.getTime() - firstOfMonth.getTime()) / 86400000) + 1);
      } else if (preset === 'last_month') {
        const firstPrev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const lastPrev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
        startYmd = firstPrev.toISOString().slice(0, 10);
        endYmd = lastPrev.toISOString().slice(0, 10);
        days = Math.max(1, Math.round((lastPrev.getTime() - firstPrev.getTime()) / 86400000) + 1);
      } else if (preset === 'custom') {
        const reqStart = url.searchParams.get('startDate');
        const reqEnd = url.searchParams.get('endDate');
        startYmd = reqStart || new Date(now.getTime() - 14 * 86400000).toISOString().slice(0, 10);
        endYmd = reqEnd || todayYmd;
        const sMs = new Date(`${startYmd}T00:00:00.000Z`).getTime();
        const eMs = new Date(`${endYmd}T00:00:00.000Z`).getTime();
        days = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
      } else if (preset === '90d') {
        days = 90;
        startYmd = new Date(now.getTime() - 89 * 86400000).toISOString().slice(0, 10);
        endYmd = todayYmd;
      } else if (preset === '365d') {
        days = 365;
        startYmd = new Date(now.getTime() - 364 * 86400000).toISOString().slice(0, 10);
        endYmd = todayYmd;
      } else if (isAllTime) {
        startYmd = '2020-01-01';
        endYmd = todayYmd;
        days = 3650;
      } else {
        days = 30;
        startYmd = new Date(now.getTime() - 29 * 86400000).toISOString().slice(0, 10);
        endYmd = todayYmd;
      }

      const startDateObj = new Date(`${startYmd}T00:00:00.000Z`);
      const endDateObj = new Date(`${endYmd}T23:59:59.999Z`);
      const startIso = `${startYmd}T00:00:00.000Z`;
      const endIso = `${endYmd}T23:59:59.999Z`;
      const prevStartIso = new Date(startDateObj.getTime() - days * 86400000).toISOString();

      let ordersQuery = service
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false });
      if (!isAllTime) {
        ordersQuery = ordersQuery.gte('created_at', prevStartIso);
      }
      if (channel === 'D2C' || channel === 'B2B') {
        ordersQuery = ordersQuery.eq('channel', channel);
      }

      const [
        { data: allOrders },
        { data: products },
        { data: inventory },
        { data: ingredients },
        { data: profiles },
        { data: b2bBusinesses },
        { data: b2bRequests },
        { data: creators },
        { data: batches },
        { data: tickets },
        { data: payments },
        { data: banners },
        { data: collections },
        { data: auditLogs },
      ] = await Promise.all([
        ordersQuery,
        service.from('products').select('*').order('id', { ascending: true }),
        service.from('inventory').select('*'),
        service.from('ingredients').select('*'),
        service.from('profiles').select('id, name, email, phone, city, status, created_at').eq('is_staff', false).order('created_at', { ascending: false }),
        service.from('b2b_businesses').select('id, kyc_status'),
        service.from('b2b_requests').select('id, status'),
        service.from('creators').select('id, approval_status'),
        service.from('inventory_batches').select('id, coa_url'),
        service.from('support_tickets').select('id, status'),
        service.from('payments').select('id, refund_status, refund_amount_paise'),
        service.from('content_banners').select('*').eq('status', 'live'),
        service.from('merchandising_collections').select('*').eq('status', 'live'),
        service.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(20),
      ]);

      const rawOrders = (allOrders || []) as Record<string, unknown>[];
      const currOrders = isAllTime
        ? rawOrders
        : rawOrders.filter((o) => String(o.created_at || '') >= startIso && String(o.created_at || '') <= endIso);
      const prevOrders = isAllTime
        ? []
        : rawOrders.filter((o) => String(o.created_at || '') >= prevStartIso && String(o.created_at || '') < startIso);
      if (isAllTime && rawOrders.length > 0) {
        const earliest = String(rawOrders[rawOrders.length - 1]?.created_at || '').slice(0, 10);
        if (earliest) startYmd = earliest;
      }

      const isActiveOrder = (o: Record<string, unknown>) =>
        String(o.fulfilment_status || '') !== 'Cancelled' && String(o.payment_status || '') !== 'Cancelled';
      const validCurr = currOrders.filter(isActiveOrder);
      const validPrev = prevOrders.filter(isActiveOrder);

      const totalRevenue = Number(validCurr.reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2));
      const prevRevenue = Number(validPrev.reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2));
      const totalOrders = currOrders.length;
      const prevOrderCount = prevOrders.length;
      const aov = validCurr.length > 0 ? Number((totalRevenue / validCurr.length).toFixed(2)) : 0;
      const prevAov = validPrev.length > 0 ? Number((prevRevenue / validPrev.length).toFixed(2)) : 0;

      const todayOrdersList = rawOrders.filter((o) => String(o.created_at || '').startsWith(todayYmd));
      const yestOrdersList = rawOrders.filter((o) => String(o.created_at || '').startsWith(yestYmd));
      const todayRevenue = Number(todayOrdersList.filter(isActiveOrder).reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2));
      const yesterdayRevenue = Number(yestOrdersList.filter(isActiveOrder).reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2));

      const weekAgoIso = new Date(now.getTime() - 7 * 86400000).toISOString();
      const twoWeeksAgoIso = new Date(now.getTime() - 14 * 86400000).toISOString();
      const thisWeekRevenue = Number(
        rawOrders.filter((o) => isActiveOrder(o) && String(o.created_at || '') >= weekAgoIso).reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2)
      );
      const prevWeekRevenue = Number(
        rawOrders.filter((o) => isActiveOrder(o) && String(o.created_at || '') >= twoWeeksAgoIso && String(o.created_at || '') < weekAgoIso).reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2)
      );

      const completedOrders = currOrders.filter((o) => String(o.fulfilment_status || '') === 'Delivered').length;
      const cancelledOrders = currOrders.filter((o) => String(o.fulfilment_status || '') === 'Cancelled').length;
      const returnedOrders = currOrders.filter((o) => String(o.fulfilment_status || '').toLowerCase().includes('return')).length;
      const pendingOrders = Math.max(0, totalOrders - completedOrders - cancelledOrders);

      const refundRows = (payments || []).filter((p: { refund_status?: string }) => p.refund_status && p.refund_status !== 'None');
      const refundCount = refundRows.length;
      const refundAmount = Number(
        refundRows.reduce((s: number, p: { refund_amount_paise?: number }) => s + Number(p.refund_amount_paise || 0) / 100, 0).toFixed(2)
      );

      // Build dailySeries across window
      const dailyMap = new Map<string, { date: string; label: string; revenue: number; prevRevenue: number; orders: number; completed: number; pending: number; cancelled: number }>();
      if (isAllTime) {
        const dateSet = new Set<string>(currOrders.map((o) => String(o.created_at || '').slice(0, 10)).filter(Boolean));
        if (dateSet.size === 0) dateSet.add(todayYmd);
        const sortedDates = Array.from(dateSet).sort();
        for (const dStr of sortedDates) {
          dailyMap.set(dStr, {
            date: dStr,
            label: formatDayLabel(dStr),
            revenue: 0,
            prevRevenue: 0,
            orders: 0,
            completed: 0,
            pending: 0,
            cancelled: 0,
          });
        }
      } else {
        const numDays = Math.min(90, Math.max(1, days));
        for (let i = numDays - 1; i >= 0; i--) {
          const dStr = new Date(endDateObj.getTime() - i * 86400000).toISOString().slice(0, 10);
          dailyMap.set(dStr, {
            date: dStr,
            label: formatDayLabel(dStr),
            revenue: 0,
            prevRevenue: 0,
            orders: 0,
            completed: 0,
            pending: 0,
            cancelled: 0,
          });
        }
      }
      for (const o of currOrders) {
        const dStr = String(o.created_at || '').slice(0, 10);
        const slot = dailyMap.get(dStr);
        if (!slot) continue;
        slot.orders += 1;
        const st = String(o.fulfilment_status || '');
        if (st === 'Delivered') slot.completed += 1;
        else if (st === 'Cancelled') slot.cancelled += 1;
        else slot.pending += 1;
        if (isActiveOrder(o)) slot.revenue = Number((slot.revenue + Number(o.total || 0)).toFixed(2));
      }
      const dailySeries = Array.from(dailyMap.values());
      const nonZeroDays = dailySeries.filter((d) => d.revenue > 0);
      const highestDay = nonZeroDays.length > 0 ? [...nonZeroDays].sort((a, b) => b.revenue - a.revenue)[0] : null;
      const lowestDay = nonZeroDays.length > 0 ? [...nonZeroDays].sort((a, b) => a.revenue - b.revenue)[0] : null;
      const avgDailyRevenue = Number((totalRevenue / Math.max(1, dailySeries.length)).toFixed(2));

      // Hourly activity (24 buckets)
      const hourlyActivity = Array.from({ length: 24 }, (_, h) => ({
        hour: `${String(h).padStart(2, '0')}:00`,
        orders: 0,
        revenue: 0,
      }));
      for (const o of currOrders) {
        const dt = new Date(String(o.created_at || ''));
        if (!Number.isNaN(dt.getTime())) {
          const h = dt.getUTCHours();
          hourlyActivity[h].orders += 1;
          if (isActiveOrder(o)) hourlyActivity[h].revenue = Number((hourlyActivity[h].revenue + Number(o.total || 0)).toFixed(2));
        }
      }
      const peakHourCandidate = [...hourlyActivity].sort((a, b) => b.orders - a.orders)[0];
      const peakHour = peakHourCandidate && peakHourCandidate.orders > 0 ? peakHourCandidate : null;

      // Status & payment distributions
      const statusCounts = new Map<string, number>();
      const payCounts = new Map<string, number>();
      const geoCounts = new Map<string, { city: string; orders: number; revenue: number }>();
      for (const o of currOrders) {
        const st = String(o.fulfilment_status || 'Order Placed');
        statusCounts.set(st, (statusCounts.get(st) || 0) + 1);
        const pm = String(o.payment_method || 'Cash on Delivery');
        payCounts.set(pm, (payCounts.get(pm) || 0) + 1);
        const addr = (o.delivery_address || {}) as { city?: string };
        const city = String(addr.city || 'India').trim() || 'India';
        const g = geoCounts.get(city) || { city, orders: 0, revenue: 0 };
        g.orders += 1;
        if (isActiveOrder(o)) g.revenue = Number((g.revenue + Number(o.total || 0)).toFixed(2));
        geoCounts.set(city, g);
      }
      const orderStatusDist = Array.from(statusCounts.entries()).map(([name, value]) => ({ name, value }));
      const paymentMethodDist = Array.from(payCounts.entries()).map(([name, value]) => ({ name, value }));
      const geoSales = Array.from(geoCounts.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

      // Products intelligence
      const prodStats = new Map<number, { units: number; revenue: number }>();
      const catRev = new Map<string, number>();
      const prodKindMap = new Map<number, string>();
      for (const p of (products || []) as Record<string, unknown>[]) {
        prodKindMap.set(Number(p.id), String(p.kind || 'Spices'));
      }
      for (const o of validCurr) {
        for (const it of (o.order_items || []) as { product_id?: number; qty: number; line_total: number }[]) {
          if (!it.product_id) continue;
          const cur = prodStats.get(it.product_id) || { units: 0, revenue: 0 };
          cur.units += Number(it.qty || 0);
          cur.revenue += Number(it.line_total || 0);
          prodStats.set(it.product_id, cur);
          const kind = prodKindMap.get(it.product_id) || 'Spices';
          catRev.set(kind, Number(((catRev.get(kind) || 0) + Number(it.line_total || 0)).toFixed(2)));
        }
      }
      const invByProd = new Map<number, { avail: number; min: number }>();
      for (const inv of (inventory || []) as { product_id: number; stock_qty: number; reserved_qty: number; min_stock_level: number }[]) {
        const cur = invByProd.get(inv.product_id) || { avail: 0, min: inv.min_stock_level || 10 };
        cur.avail += Math.max(0, Number(inv.stock_qty) - Number(inv.reserved_qty));
        invByProd.set(inv.product_id, cur);
      }
      const productList = ((products || []) as Record<string, unknown>[]).map((p) => {
        const st = prodStats.get(Number(p.id)) || { units: 0, revenue: 0 };
        const inv = invByProd.get(Number(p.id)) || { avail: 0, min: 10 };
        const stockStatus = inv.avail === 0 ? 'Out of Stock' : inv.avail <= inv.min ? 'Low Stock' : 'In Stock';
        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          kind: p.kind,
          image: p.primary_image_url || '/products/garam masala.png',
          price: Number(p.base_price || 0),
          stockQty: inv.avail,
          stockStatus,
          units: st.units,
          unitsSold: st.units,
          revenue: Number(st.revenue.toFixed(2)),
        };
      });

      const categoryRevenue = Array.from(catRev.entries()).map(([name, value]) => ({ name, value }));

      // Customer Intelligence
      const custRows = (profiles || []) as Record<string, unknown>[];
      const ordByCust = new Map<string, { count: number; spend: number; lastAt: string }>();
      for (const o of validCurr) {
        const k = String(o.user_id || '');
        if (!k) continue;
        const cur = ordByCust.get(k) || { count: 0, spend: 0, lastAt: '' };
        cur.count += 1;
        cur.spend += Number(o.total || 0);
        if (String(o.created_at || '') > cur.lastAt) cur.lastAt = String(o.created_at || '');
        ordByCust.set(k, cur);
      }
      const customerTable = custRows.map((c) => {
        const st = ordByCust.get(String(c.id)) || { count: 0, spend: 0, lastAt: '' };
        const segment = st.spend >= 2000 ? 'High-Value' : st.count >= 2 ? 'Repeat Buyer' : st.count === 1 ? 'First-Time Buyer' : 'New Lead';
        return {
          id: c.id,
          name: c.name || 'Customer',
          email: c.email || '',
          phone: c.phone || '',
          city: c.city || '',
          totalOrders: st.count,
          totalSpending: Math.round(st.spend),
          lastPurchase: st.lastAt ? st.lastAt.slice(0, 10) : '—',
          status: c.status || 'active',
          segment,
          joinedAt: String(c.created_at || '').slice(0, 10),
        };
      });
      const buyers = customerTable.filter((c) => c.totalOrders > 0);
      const returningCustomers = buyers.filter((c) => c.totalOrders >= 2).length;
      const newCustomers = custRows.filter((c) => String(c.created_at || '') >= startIso).length;
      const repeatPurchaseRate = buyers.length > 0 ? Math.round((returningCustomers / buyers.length) * 100) : 0;
      const avgCustomerSpend = buyers.length > 0 ? Math.round(buyers.reduce((s, c) => s + c.totalSpending, 0) / buyers.length) : 0;

      const lowStockIngredients = ((ingredients || []) as Record<string, unknown>[]).filter(
        (ing) => Number(ing.available_qty || 0) <= Number(ing.min_stock_level || 10)
      );
      const lowStockProductsCount = productList.filter((p) => p.stockStatus !== 'In Stock').length;

      const totalDiscounts = Number(validCurr.reduce((s, o) => s + Number(o.discount || 0), 0).toFixed(2));
      const totalShipping = Number(validCurr.reduce((s, o) => s + Number(o.delivery_fee || 0), 0).toFixed(2));
      const totalTax = Number(validCurr.reduce((s, o) => s + Number(o.gst_tax || 0), 0).toFixed(2));
      const grossSales = Number((totalRevenue + totalDiscounts).toFixed(2));

      const alerts = {
        pendingB2bKyc: (b2bBusinesses || []).filter((b: { kyc_status: string }) => b.kyc_status === 'pending').length,
        pendingKyc: (b2bBusinesses || []).filter((b: { kyc_status: string }) => b.kyc_status === 'pending').length,
        pendingRfqs: (b2bRequests || []).filter((r: { status: string }) => r.status === 'Pending' || r.status === 'Countered').length,
        lowStockProducts: lowStockProductsCount,
        lowStockIngredients: lowStockIngredients.length,
        pendingCreators: (creators || []).filter((c: { approval_status: string }) => c.approval_status === 'pending').length,
        openTickets: (tickets || []).filter((t: { status: string }) => t.status !== 'Resolved' && t.status !== 'Closed').length,
        pendingRefunds: refundRows.filter((r: { refund_status?: string }) => r.refund_status === 'Requested').length,
        batchesMissingCoa: (batches || []).filter((b: { coa_url?: string }) => !b.coa_url).length,
      };

      const d2cOrdersList = currOrders.filter((o) => String(o.channel || 'D2C') !== 'B2B');
      const b2bOrdersList = currOrders.filter((o) => String(o.channel || '') === 'B2B');
      const d2cRevenue = Number(d2cOrdersList.filter(isActiveOrder).reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2));
      const b2bRevenue = Number(b2bOrdersList.filter(isActiveOrder).reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2));

      return jsonOk(req, {
        range: preset,
        channel,
        lastUpdated: now.toISOString(),
        window: { preset, startYmd: isAllTime && rawOrders.length === 0 ? 'All Time' : startYmd, endYmd, startIso, endIso, days },
        exportOrders: currOrders.map((o) => ({
          id: o.id,
          created_at: o.created_at,
          customer_name: o.customer_name || '',
          customer_email: o.customer_email || '',
          channel: o.channel || 'D2C',
          payment_method: o.payment_method || '',
          payment_status: o.payment_status || '',
          fulfilment_status: o.fulfilment_status || '',
          subtotal: Number(o.subtotal || 0),
          discount: Number(o.discount || 0),
          gst_tax: Number(o.gst_tax || 0),
          delivery_fee: Number(o.delivery_fee || 0),
          total: Number(o.total || 0),
        })),
        executive: {
          totalRevenue,
          prevRevenue,
          revenueChangePct: pctChange(totalRevenue, prevRevenue),
          totalOrders,
          aov,
          d2cRevenue,
          d2cOrders: d2cOrdersList.length,
          b2bRevenue,
          b2bOrders: b2bOrdersList.length,
          repeatRate: repeatPurchaseRate,
          newCustomers,
          ltv: avgCustomerSpend,
        },
        series: dailySeries,
        revenueByCategory: categoryRevenue.map((c) => ({ category: c.name, revenue: c.value })),
        b2b: {
          totalBusinesses: (b2bBusinesses || []).length,
          approvedBusinesses: (b2bBusinesses || []).filter((b: { kyc_status: string }) => b.kyc_status === 'approved').length,
          pendingKyc: alerts.pendingB2bKyc,
          totalRfqs: (b2bRequests || []).length,
          pendingRfqs: alerts.pendingRfqs,
          convertedRfqs: (b2bRequests || []).filter((r: { status: string }) => r.status === 'Converted').length,
          revenue: b2bRevenue,
          orders: b2bOrdersList.length,
        },
        inventory: {
          totalSkus: productList.length,
          lowStockProducts: lowStockProductsCount,
          lowStockIngredients: lowStockIngredients.length,
          outOfStock: productList.filter((p) => p.stockStatus === 'Out of Stock').length,
          lowStockList: lowStockIngredients.slice(0, 10),
        },
        campaigns: {
          activeBanners: (banners || []).length,
          activeCollections: (collections || []).length,
          items: [],
        },
        payments: {
          totalCaptured: totalRevenue,
          refundCount,
          refundAmount,
          methods: paymentMethodDist,
        },
        fulfilment: {
          completed: completedOrders,
          pending: pendingOrders,
          cancelled: cancelledOrders,
          returned: returnedOrders,
          stages: orderStatusDist,
        },
        kpis: {
          totalRevenue,
          totalOrders,
          paidOrders: validCurr.length,
          aov,
          totalCustomers: custRows.length,
        },
        overview: {
          totalRevenue,
          prevRevenue,
          revenueChangePct: pctChange(totalRevenue, prevRevenue),
          todayRevenue,
          yesterdayRevenue,
          todayVsYesterdayPct: pctChange(todayRevenue, yesterdayRevenue),
          totalOrders,
          prevOrderCount,
          ordersChangePct: pctChange(totalOrders, prevOrderCount),
          todayOrders: todayOrdersList.length,
          yesterdayOrders: yestOrdersList.length,
          aov,
          prevAov,
          aovChangePct: pctChange(aov, prevAov),
          totalCustomers: custRows.length,
          newCustomers,
          prevNewCustomers: 0,
          newCustomersChangePct: null,
          returningCustomers,
          repeatPurchaseRate,
          conversionRate: null,
          pendingOrders,
          completedOrders,
          cancelledOrders,
          returnedOrders,
          refundCount,
          refundAmount,
        },
        dailySales: {
          dailySeries,
          highestDay,
          lowestDay,
          hourlyActivity,
          peakHour,
          performance: {
            today: todayRevenue,
            yesterday: yesterdayRevenue,
            thisWeek: thisWeekRevenue,
            prevWeek: prevWeekRevenue,
            thisMonth: totalRevenue,
            lastMonth: prevRevenue,
            avgDailyRevenue,
            bestDay: highestDay,
          },
          comparisons: {
            todayVsYesterdayPct: pctChange(todayRevenue, yesterdayRevenue),
            weekVsPrevWeekPct: pctChange(thisWeekRevenue, prevWeekRevenue),
            monthVsLastMonthPct: pctChange(totalRevenue, prevRevenue),
          },
        },
        dailySeries,
        charts: {
          monthlySeries: [{ label: endYmd.slice(0, 7), revenue: totalRevenue, orders: totalOrders }],
          categoryRevenue,
          orderStatusDist,
          paymentMethodDist,
          geoSales,
          customerAcquisitionSeries: dailySeries.slice(-14).map((d) => ({
            label: d.label,
            newCustomers: custRows.filter((c) => String(c.created_at || '').startsWith(d.date)).length,
            returningOrders: 0,
          })),
        },
        financials: {
          grossSales,
          netSales: totalRevenue,
          discounts: totalDiscounts,
          refunds: refundAmount,
          shippingCharges: totalShipping,
          taxCollected: totalTax,
          cogsAvailable: false,
          cogsNote: 'Product-level unit COGS is not yet configured in the SKU table.',
        },
        products: {
          totalProducts: productList.length,
          activeProducts: ((products || []) as { published?: boolean }[]).filter((p) => p.published).length,
          lowStockCount: productList.filter((p) => p.stockStatus === 'Low Stock').length,
          outOfStockCount: productList.filter((p) => p.stockStatus === 'Out of Stock').length,
          list: productList,
          bestSellers: [...productList].sort((a, b) => b.revenue - a.revenue || b.units - a.units).slice(0, 6),
          topByRevenue: [...productList].sort((a, b) => b.revenue - a.revenue).slice(0, 10),
          lowStockHighDemand: productList.filter((p) => p.stockQty <= 15),
          growing: productList.slice(0, 5),
          declining: [],
        },
        customers: {
          totalCustomers: custRows.length,
          newCustomers,
          returningCustomers,
          repeatPurchaseRate,
          avgCustomerSpend,
          segments: {
            firstTime: customerTable.filter((c) => c.segment === 'First-Time Buyer').length,
            repeat: customerTable.filter((c) => c.segment === 'Repeat Buyer').length,
            highValue: customerTable.filter((c) => c.segment === 'High-Value').length,
            inactive: customerTable.filter((c) => c.segment === 'Inactive' || c.segment === 'New Lead').length,
          },
          table: customerTable,
          list: customerTable,
          mostValuable: [...customerTable].sort((a, b) => b.totalSpending - a.totalSpending).slice(0, 5),
          recentRegistrations: customerTable.slice(0, 6),
        },
        alerts,
        inventoryHealth: {
          lowStockCount: lowStockIngredients.length,
          lowStockList: lowStockIngredients.slice(0, 5),
        },
        recentOrders: currOrders.slice(0, 15),
        activeBanners: banners || [],
        liveBanners: banners || [],
        activeCollections: (collections || []).map((c: Record<string, unknown>) => ({
          ...c,
          collectionType: c.collection_type,
        })),
        recentActivity: (auditLogs || []).map((l: Record<string, unknown>) => ({
          ...l,
          admin_email: l.actor_email,
        })),
        auditLogs: auditLogs || [],
      });
    }

    // 3. Reports Generator & Saved Presets
    if (path === '/reports/generate' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'reports', 'view')) return jsonErr(req, 403, 'Missing permission: reports:view');
      const reportType = url.searchParams.get('type') || 'sales';
      const channel = (url.searchParams.get('channel') || 'ALL').toUpperCase();

      if (reportType === 'inventory' || reportType === 'products') {
        const [{ data: prods }, { data: invs }] = await Promise.all([
          service.from('products').select('id, sku, name, kind, base_price, wholesale_price, published'),
          service.from('inventory').select('product_id, stock_qty, min_stock_level'),
        ]);
        const invMap = new Map<number, { stock_qty: number; min_stock_level: number }>();
        for (const i of invs || []) if (!invMap.has(i.product_id)) invMap.set(i.product_id, i);
        const columns = ['SKU', 'Product', 'Category', 'Retail Price', 'Wholesale/kg', 'Stock Qty', 'Published'];
        const rows = (prods || []).map((p: Record<string, unknown>) => {
          const inv = invMap.get(Number(p.id));
          return [p.sku, p.name, p.kind, Number(p.base_price || 0), Number(p.wholesale_price || 0), inv?.stock_qty ?? 0, p.published ? 'Yes' : 'No'];
        });
        return jsonOk(req, { type: reportType, columns, rows });
      }
      if (reportType === 'customers') {
        const { data } = await service.from('profiles').select('id, name, email, phone, status, created_at').eq('is_staff', false).order('created_at', { ascending: false });
        const columns = ['Name', 'Email', 'Phone', 'Status', 'Joined'];
        const rows = (data || []).map((c: Record<string, unknown>) => [c.name, c.email, c.phone || '—', c.status || 'active', String(c.created_at || '').slice(0, 10)]);
        return jsonOk(req, { type: reportType, columns, rows });
      }
      if (reportType === 'b2b') {
        const { data } = await service.from('b2b_requests').select('id, request_type, business_name, title, quoted_rate, status, created_at').order('created_at', { ascending: false });
        const columns = ['Ref ID', 'Type', 'Business', 'Title', 'Quoted Rate', 'Status', 'Date'];
        const rows = (data || []).map((r: Record<string, unknown>) => [r.id, r.request_type, r.business_name, r.title, r.quoted_rate ?? '—', r.status, String(r.created_at || '').slice(0, 10)]);
        return jsonOk(req, { type: reportType, columns, rows });
      }
      if (reportType === 'creators') {
        const { data } = await service.from('creators').select('name, handle, email, commission_rate, approval_status, account_status, created_at').order('created_at', { ascending: false });
        const columns = ['Creator', 'Handle', 'Email', 'Commission %', 'Approval', 'Status', 'Joined'];
        const rows = (data || []).map((c: Record<string, unknown>) => [c.name, c.handle, c.email, `${c.commission_rate ?? 10}%`, c.approval_status, c.account_status, String(c.created_at || '').slice(0, 10)]);
        return jsonOk(req, { type: reportType, columns, rows });
      }
      if (reportType === 'payments') {
        const { data } = await service.from('payments').select('id, order_id, provider, amount_paise, status, refund_status, created_at').order('created_at', { ascending: false }).limit(300);
        const columns = ['Payment ID', 'Order ID', 'Provider', 'Amount (INR)', 'Status', 'Refund', 'Date'];
        const rows = (data || []).map((p: Record<string, unknown>) => [p.id, p.order_id, p.provider, Number(p.amount_paise || 0) / 100, p.status, p.refund_status, String(p.created_at || '').slice(0, 10)]);
        return jsonOk(req, { type: reportType, columns, rows });
      }
      if (reportType === 'blends') {
        const { data } = await service.from('custom_blends').select('blend_name, owner_name, owner_type, total_grams, calculated_price, approval_status, production_status, created_at').order('created_at', { ascending: false });
        const columns = ['Blend', 'Owner', 'Type', 'Grams', 'Price', 'Approval', 'Production', 'Date'];
        const rows = (data || []).map((b: Record<string, unknown>) => [b.blend_name, b.owner_name, b.owner_type, b.total_grams, b.calculated_price, b.approval_status, b.production_status, String(b.created_at || '').slice(0, 10)]);
        return jsonOk(req, { type: reportType, columns, rows });
      }
      if (reportType === 'support') {
        const { data } = await service.from('support_tickets').select('id, source, email, category, priority, subject, status, created_at').order('created_at', { ascending: false });
        const columns = ['Ticket ID', 'Channel', 'Email', 'Category', 'Priority', 'Subject', 'Status', 'Date'];
        const rows = (data || []).map((t: Record<string, unknown>) => [t.id, t.source, t.email, t.category, t.priority, t.subject, t.status, String(t.created_at || '').slice(0, 10)]);
        return jsonOk(req, { type: reportType, columns, rows });
      }

      let q = service.from('orders').select('id, channel, customer_name, total, payment_status, fulfilment_status, created_at').order('created_at', { ascending: false }).limit(500);
      if (channel === 'D2C' || channel === 'B2B') q = q.eq('channel', channel);
      const { data } = await q;
      const columns = ['Order ID', 'Channel', 'Customer', 'Total (INR)', 'Payment', 'Fulfilment', 'Date'];
      const rows = (data || []).map((o: Record<string, unknown>) => [o.id, o.channel, o.customer_name, Number(o.total || 0), o.payment_status, o.fulfilment_status, String(o.created_at || '').slice(0, 10)]);
      return jsonOk(req, { type: reportType, columns, rows });
    }

    if (path === '/reports/saved' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'reports', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data } = await service.from('saved_reports').select('*').order('created_at', { ascending: false });
      return jsonOk(req, { saved: data || [], reports: data || [] });
    }

    if (path === '/reports/saved' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'reports', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('saved_reports').insert({
        name: String(body.name || 'Saved Report').trim(),
        report_type: String(body.report_type ?? body.reportType ?? 'sales'),
        filters: body.filters || {},
        schedule_cadence: String(body.schedule_cadence ?? body.scheduleCadence ?? 'none'),
        created_by: ctx.email,
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { report: data }, 201);
    }

    const repDel = path.match(/^\/reports\/saved\/(\d+)$/);
    if (repDel && method === 'DELETE') {
      if (!hasStaffPermission(ctx, 'reports', 'delete')) return jsonErr(req, 403, 'Forbidden');
      await service.from('saved_reports').delete().eq('id', Number(repDel[1]));
      return jsonOk(req, { ok: true });
    }

    return jsonErr(req, 404, `Unknown admin-bi route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'BI service error.');
  }
});
