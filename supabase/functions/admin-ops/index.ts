// Supabase Edge Function: admin-ops
// Full Admin & Staff RBAC CRUD API across Products, Orders, Inventory/Ingredients, Batches/COA,
// Customers, B2B KYC & RFQs, Blends, Payments/Refunds, Offers, Subscriptions, Support Tickets,
// Content Studio (Banners/Versions/Collections), Editorial CMS, Creators Hub, Staff RBAC, and Store Settings.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import {
  checkAdminMfa,
  getAuthContext,
  getServiceClient,
  hasStaffPermission,
  recordAuditLog,
  type AuthContext,
} from '../_shared/authGuard.ts';
import { sha256Hex } from '../_shared/crypto.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/admin-ops');
  return idx >= 0 ? url.pathname.slice(idx + '/admin-ops'.length) || '/' : url.pathname;
}

function requireAnyPerm(ctx: AuthContext, reqs: [string, string][]): boolean {
  if (ctx.isSuperAdmin) return true;
  return reqs.some(([mod, act]) => hasStaffPermission(ctx, mod, act));
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  try {
    const service = getServiceClient();
    const ctx = await getAuthContext(req, service);
    if (!ctx || !ctx.isStaff) return jsonErr(req, 401, 'Admin or staff authentication required.');

    const mfa = checkAdminMfa(ctx);
    if (!mfa.ok) return jsonErr(req, 403, mfa.error || 'MFA required.');

    const path = subpath(req);
    const method = req.method;

    // -------------------------------------------------------------------------
    // 1. STAFF SELF-SERVICE DASHBOARD & TASKS (Uses available_qty & min_stock_level)
    // -------------------------------------------------------------------------
    if (path === '/staff/me/dashboard' && method === 'GET') {
      const [{ data: tasks }, { data: recentLogs }, { data: ingredients }, { data: orders }] = await Promise.all([
        service.from('staff_tasks').select('*').eq('assigned_to_id', ctx.userId).order('created_at', { ascending: false }),
        service.from('audit_logs').select('*').eq('actor_id', ctx.userId).order('created_at', { ascending: false }).limit(20),
        requireAnyPerm(ctx, [['inventory', 'view'], ['raw_materials', 'view']])
          ? service.from('ingredients').select('id, available_qty, min_stock_level')
          : Promise.resolve({ data: [] }),
        hasStaffPermission(ctx, 'orders', 'view')
          ? service.from('orders').select('id, fulfilment_status').in('fulfilment_status', ['Pending', 'Order Placed', 'Order Processing'])
          : Promise.resolve({ data: [] }),
      ]);

      const lowStockIngredients = (ingredients || []).filter(
        (i: { available_qty: number; min_stock_level: number }) => Number(i.available_qty) <= Number(i.min_stock_level)
      ).length;

      return jsonOk(req, {
        profile: ctx.profile,
        permissions: ctx.permissions,
        tasks: tasks || [],
        recentActivity: recentLogs || [],
        counters: {
          pendingOrders: (orders || []).length,
          lowStockIngredients,
          pendingTasks: (tasks || []).filter((t: { status: string }) => t.status !== 'Completed').length,
        },
      });
    }

    const myTaskPatch = path.match(/^\/staff\/me\/tasks\/(\d+)$/);
    if (myTaskPatch && method === 'PATCH') {
      const taskId = Number(myTaskPatch[1]);
      const body = await req.json();
      const { data: task } = await service.from('staff_tasks').select('*').eq('id', taskId).maybeSingle();
      if (!task || (task.assigned_to_id !== ctx.userId && !ctx.isSuperAdmin)) {
        return jsonErr(req, 404, 'Task not found.');
      }
      const { data: updated, error } = await service
        .from('staff_tasks')
        .update({ status: String(body.status || 'In Progress'), updated_at: new Date().toISOString() })
        .eq('id', taskId)
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { task: updated });
    }

    // -------------------------------------------------------------------------
    // 2. PRODUCTS CRUD (Auto-triggers Google Sheets outbox on insert/update/delete)
    // -------------------------------------------------------------------------
    if (path === '/products' && method === 'GET') {
      if (!requireAnyPerm(ctx, [['products', 'view'], ['settings', 'view'], ['recipes', 'view']])) {
        return jsonErr(req, 403, 'Missing permission: products:view');
      }
      const [{ data: products }, { data: inventory }, { data: variants }] = await Promise.all([
        service.from('products').select('*').order('id', { ascending: false }),
        service.from('inventory').select('product_id, stock_qty, reserved_qty, min_stock_level'),
        service.from('product_variants').select('*').order('weight_grams', { ascending: true }),
      ]);
      const invMap = new Map<number, { stock_qty: number; reserved_qty: number; min_stock_level: number }>();
      for (const inv of inventory || []) {
        if (!invMap.has(inv.product_id)) invMap.set(inv.product_id, inv);
      }
      const varMap = new Map<number, unknown[]>();
      for (const v of variants || []) {
        const list = varMap.get(v.product_id) || [];
        list.push(v);
        varMap.set(v.product_id, list);
      }
      return jsonOk(req, {
        products: (products || []).map((p: Record<string, unknown>) => {
          const inv = invMap.get(Number(p.id));
          return {
            ...p,
            price: p.base_price,
            image: p.primary_image_url,
            stock_qty: inv?.stock_qty ?? 0,
            reserved_qty: inv?.reserved_qty ?? 0,
            min_stock_level: inv?.min_stock_level ?? 10,
            variants: varMap.get(Number(p.id)) || [],
          };
        }),
      });
    }

    if (path === '/products' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'products', 'create')) return jsonErr(req, 403, 'Missing permission: products:create');
      const body = await req.json();
      const basePrice = Math.max(0, Number(body.price ?? body.base_price ?? 0));
      const sku = String(body.sku || `BL-${Date.now().toString(36).toUpperCase()}`).trim();
      const { data: prod, error } = await service
        .from('products')
        .insert({
          sku,
          name: String(body.name || '').trim(),
          kind: String(body.kind || 'Ground Spices'),
          subcategory: String(body.subcategory || ''),
          unit: String(body.unit || '100 g'),
          pack_sizes: Array.isArray(body.packSizes) ? body.packSizes : ['100 g', '250 g', '500 g'],
          heat: String(body.heat || 'Medium'),
          note: String(body.note || ''),
          description: String(body.description || ''),
          origin: String(body.origin || ''),
          primary_image_url: String(body.image || body.primary_image_url || ''),
          base_price: basePrice,
          mrp: body.mrp ? Number(body.mrp) : null,
          discount_price: body.discount_price ? Number(body.discount_price) : null,
          wholesale_price: Number(body.wholesale_price ?? 480),
          moq_kg: Math.max(1, Number(body.moq_kg ?? 5)),
          published: body.published !== false,
          bestseller: Boolean(body.bestseller),
          featured: Boolean(body.featured),
          trending: Boolean(body.trending),
          source_type: body.source_type === 'creator' ? 'creator' : 'admin',
          creator_name: String(body.creator_name || ''),
          seo_title: String(body.seo_title || ''),
          seo_description: String(body.seo_description || ''),
        })
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);

      await service.from('product_variants').insert([
        { product_id: prod.id, pack_label: '100 g', weight_grams: 100, sku_suffix: '100G', price: basePrice, is_default: true },
        { product_id: prod.id, pack_label: '250 g', weight_grams: 250, sku_suffix: '250G', price: Number((basePrice * 2.35).toFixed(2)) },
        { product_id: prod.id, pack_label: '500 g', weight_grams: 500, sku_suffix: '500G', price: Number((basePrice * 4.45).toFixed(2)) },
      ]);
      await service.from('inventory').insert({
        product_id: prod.id,
        stock_qty: Math.max(0, Number(body.stock_qty ?? 50)),
        min_stock_level: Math.max(0, Number(body.min_stock_level ?? 10)),
      });

      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'product.create', 'product', prod.id, { sku, name: prod.name }, req);
      return jsonOk(req, { product: prod }, 201);
    }

    const prodMatch = path.match(/^\/products\/(\d+)$/);
    if (prodMatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'products', 'edit')) return jsonErr(req, 403, 'Missing permission: products:edit');
      const id = Number(prodMatch[1]);
      const body = await req.json();
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      const directMap: Record<string, string> = {
        name: 'name', sku: 'sku', kind: 'kind', subcategory: 'subcategory', unit: 'unit', heat: 'heat',
        note: 'note', description: 'description', origin: 'origin', image: 'primary_image_url',
        primary_image_url: 'primary_image_url', price: 'base_price', base_price: 'base_price',
        mrp: 'mrp', discount_price: 'discount_price', wholesale_price: 'wholesale_price', moq_kg: 'moq_kg',
        published: 'published', archived: 'archived', bestseller: 'bestseller', featured: 'featured',
        trending: 'trending', seo_title: 'seo_title', seo_description: 'seo_description',
        source_type: 'source_type', creator_name: 'creator_name', pack_sizes: 'pack_sizes', packSizes: 'pack_sizes',
      };
      for (const [k, col] of Object.entries(directMap)) {
        if (body[k] !== undefined) updates[col] = body[k];
      }
      const { data: prod, error } = await service.from('products').update(updates).eq('id', id).select('*').single();
      if (error) return jsonErr(req, 400, error.message);

      if (body.stock_qty !== undefined || body.min_stock_level !== undefined) {
        await service
          .from('inventory')
          .update({
            ...(body.stock_qty !== undefined ? { stock_qty: Math.max(0, Number(body.stock_qty)) } : {}),
            ...(body.min_stock_level !== undefined ? { min_stock_level: Math.max(0, Number(body.min_stock_level)) } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('product_id', id)
          .is('variant_id', null);
      }

      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'product.update', 'product', id, updates, req);
      return jsonOk(req, { product: prod });
    }

    if (prodMatch && method === 'DELETE') {
      if (!hasStaffPermission(ctx, 'products', 'delete')) return jsonErr(req, 403, 'Missing permission: products:delete');
      const id = Number(prodMatch[1]);
      const { error } = await service.from('products').delete().eq('id', id);
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'product.delete', 'product', id, {}, req);
      return jsonOk(req, { ok: true });
    }

    // -------------------------------------------------------------------------
    // 3. ORDERS & SHIPPING
    // -------------------------------------------------------------------------
    if (path === '/orders' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'orders', 'view')) return jsonErr(req, 403, 'Missing permission: orders:view');
      const { data: orders } = await service
        .from('orders')
        .select('*, order_items(*), order_status_history(*)')
        .order('created_at', { ascending: false })
        .limit(200);
      return jsonOk(req, { orders: orders || [] });
    }

    const orderMatch = path.match(/^\/orders\/([^/]+)$/);
    if (orderMatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'orders', 'edit')) return jsonErr(req, 403, 'Missing permission: orders:edit');
      const orderId = decodeURIComponent(orderMatch[1]);
      const body = await req.json();
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      for (const col of ['fulfilment_status', 'payment_status', 'tracking_step', 'courier', 'awb_number', 'estimated_delivery', 'internal_notes']) {
        if (body[col] !== undefined) updates[col] = body[col];
      }
      if (body.fulfilment_status && body.tracking_step === undefined) {
        const st = String(body.fulfilment_status);
        const stepMap: Record<string, number> = {
          'Order Placed': 1,
          'Payment Confirmed': 2,
          'Order Processing': 2,
          Packed: 3,
          Shipped: 4,
          'Out for Delivery': 5,
          Delivered: 6,
          Cancelled: 0,
          Returned: 6,
        };
        if (stepMap[st] !== undefined) updates.tracking_step = stepMap[st];
      }
      const { data: order, error } = await service.from('orders').update(updates).eq('id', orderId).select('*').single();
      if (error) return jsonErr(req, 400, error.message);

      if (body.fulfilment_status) {
        await service.from('order_status_history').insert({
          order_id: orderId,
          status: String(body.fulfilment_status),
          note: String(body.note || body.internal_notes || ''),
          actor_email: ctx.email,
        });
      }

      // Send live customer notification on every Admin order status / payment update
      if (order?.user_id && (body.fulfilment_status || body.payment_status)) {
        const st = String(body.fulfilment_status || order.fulfilment_status || '');
        const courierTxt = String(order.courier || body.courier || '').trim();
        const awbTxt = String(order.awb_number || body.awb_number || '').trim();
        const etaTxt = String(order.estimated_delivery || body.estimated_delivery || '').trim();
        const trackingSuffix = [
          courierTxt ? `Courier: ${courierTxt}` : '',
          awbTxt ? `Tracking ID: ${awbTxt}` : '',
          etaTxt ? `Est. delivery: ${etaTxt}` : '',
        ]
          .filter(Boolean)
          .join(' · ');

        let notifTitle = `Order #${orderId} Updated`;
        let notifDesc = `Your order status is now ${st}.`;
        if (body.fulfilment_status) {
          switch (st) {
            case 'Order Processing':
              notifTitle = `Order #${orderId} Processing`;
              notifDesc = 'Our spice masters are freshly grinding and preparing your Blendsy order.';
              break;
            case 'Packed':
              notifTitle = `Order #${orderId} Packed`;
              notifDesc = 'Your Blendsy spice order is aroma-sealed, packed, and ready for courier handover.';
              break;
            case 'Shipped':
              notifTitle = `Order #${orderId} Shipped`;
              notifDesc = trackingSuffix
                ? `Your order has been shipped! ${trackingSuffix}.`
                : 'Your order has been shipped and is on its way to you.';
              break;
            case 'Out for Delivery':
              notifTitle = `Order #${orderId} Out for Delivery`;
              notifDesc = trackingSuffix
                ? `Your order is out for delivery today. ${trackingSuffix}.`
                : 'Your Blendsy order is out for delivery today.';
              break;
            case 'Delivered':
              notifTitle = `Order #${orderId} Delivered`;
              notifDesc = 'Your Blendsy spice order has been delivered. Enjoy cooking!';
              break;
            case 'Cancelled':
              notifTitle = `Order #${orderId} Cancelled`;
              notifDesc = String(body.note || body.internal_notes || 'Your order has been cancelled by Blendsy Operations.');
              break;
            default:
              notifTitle = `Order #${orderId} — ${st}`;
              notifDesc = trackingSuffix ? `Status updated to ${st}. ${trackingSuffix}.` : `Status updated to ${st}.`;
          }
        } else if (body.payment_status) {
          notifTitle = `Payment Update — Order #${orderId}`;
          notifDesc = `Payment status updated to ${String(body.payment_status)}.`;
        }

        await service.from('user_notifications').insert({
          user_id: order.user_id,
          title: notifTitle.slice(0, 160),
          description: notifDesc.slice(0, 500),
          type: 'order',
          destination: 'My Orders',
          is_read: false,
        });
      }

      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'order.update', 'order', orderId, updates, req);
      return jsonOk(req, { order });
    }

    // -------------------------------------------------------------------------
    // 4. INVENTORY, INGREDIENTS, MOVEMENTS & QUALITY BATCHES
    // -------------------------------------------------------------------------
    if (path === '/ingredients' && method === 'GET') {
      if (!requireAnyPerm(ctx, [['raw_materials', 'view'], ['inventory', 'view']])) return jsonErr(req, 403, 'Forbidden');
      const [{ data: ingredients }, { data: movements }] = await Promise.all([
        service.from('ingredients').select('*').order('id', { ascending: true }),
        service.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      return jsonOk(req, {
        ingredients: ingredients || [],
        movements: (movements || []).map((m: Record<string, unknown>) => ({
          ...m,
          actor: m.actor_email || 'Admin',
        })),
      });
    }

    if (path === '/ingredients' && method === 'POST') {
      if (!requireAnyPerm(ctx, [['raw_materials', 'create'], ['inventory', 'create']])) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('ingredients').insert({
        name: String(body.name || '').trim(),
        category: String(body.category || 'Whole Spices'),
        supplier: String(body.supplier || ''),
        origin: String(body.origin || ''),
        grade: String(body.grade || 'Grade-A'),
        moisture_spec: String(body.moisture_spec ?? body.moistureSpec ?? '<= 9.0%'),
        purchase_cost: Number(body.purchase_cost ?? body.purchaseCost ?? 0),
        available_qty: Number(body.available_qty ?? body.availableQty ?? 0),
        unit: String(body.unit || 'kg'),
        min_stock_level: Number(body.min_stock_level ?? body.minStockLevel ?? 10),
        notes: String(body.notes || ''),
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'ingredient.create', 'ingredient', data.id, {}, req);
      return jsonOk(req, { ingredient: data }, 201);
    }

    if (path === '/inventory/movements' && method === 'POST') {
      if (!requireAnyPerm(ctx, [['inventory', 'create'], ['raw_materials', 'create']])) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const ingId = body.ingredient_id ?? body.ingredientId;
      const prodId = body.product_id ?? body.productId;
      const movType = String(body.movement_type ?? body.movementType ?? 'adjustment').toLowerCase();
      const rawQty = Number(body.qty_delta ?? body.qtyDelta ?? body.qty ?? 0);
      const delta = (movType === 'damage' || movType === 'wastage') ? -Math.abs(rawQty) : rawQty;
      let resolvedName = String(body.item_name ?? body.itemName ?? '');
      let resolvedUnit = String(body.unit || 'kg');

      if (ingId) {
        const { data: ing } = await service.from('ingredients').select('*').eq('id', Number(ingId)).single();
        if (!ing) return jsonErr(req, 404, 'Ingredient not found.');
        resolvedName = resolvedName || ing.name;
        resolvedUnit = ing.unit || resolvedUnit;
        await service.from('ingredients').update({
          available_qty: Math.max(0, Number(ing.available_qty) + delta),
          updated_at: new Date().toISOString(),
        }).eq('id', ing.id);
      }
      if (prodId) {
        const { data: inv } = await service.from('inventory').select('*').eq('product_id', Number(prodId)).is('variant_id', null).maybeSingle();
        if (inv) {
          await service.from('inventory').update({
            stock_qty: Math.max(inv.reserved_qty, Number(inv.stock_qty) + Math.round(delta)),
            updated_at: new Date().toISOString(),
          }).eq('id', inv.id);
        }
      }
      const { data: mov, error } = await service.from('stock_movements').insert({
        ingredient_id: ingId ? Number(ingId) : null,
        product_id: prodId ? Number(prodId) : null,
        item_name: resolvedName || 'Stock Adjustment',
        movement_type: movType,
        qty_delta: delta,
        unit: resolvedUnit,
        note: String(body.note || ''),
        actor_id: ctx.userId,
        actor_email: ctx.email,
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'inventory.movement', 'stock_movement', mov.id, { delta }, req);
      return jsonOk(req, { movement: mov }, 201);
    }

    if (path === '/batches' && method === 'GET') {
      if (!requireAnyPerm(ctx, [['production', 'view'], ['inventory', 'view']])) return jsonErr(req, 403, 'Forbidden');
      const { data: batches } = await service.from('inventory_batches').select('*').order('created_at', { ascending: false });
      return jsonOk(req, { batches: batches || [] });
    }

    if (path === '/batches' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'production', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const batchCode = String(body.batch_code ?? body.batchCode ?? `BAT-${Date.now().toString(36).toUpperCase()}`).trim();
      const { data, error } = await service.from('inventory_batches').insert({
        batch_code: batchCode,
        lot_number: String(body.lot_number ?? body.lotNumber ?? batchCode).trim(),
        product_name: String(body.product_name ?? body.productName ?? '').trim(),
        supplier: String(body.supplier || 'Blendsy Direct Estate'),
        origin: String(body.origin || ''),
        grade: String(body.grade || 'Grade-A'),
        received_date: body.received_date ?? body.receivedDate ?? new Date().toISOString().slice(0, 10),
        expiry_date: body.expiry_date ?? body.expiryDate ?? new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
        qty_received: Number(body.qty_received ?? body.qtyReceived ?? 100),
        qty_remaining: Number(body.qty_remaining ?? body.qtyRemaining ?? body.qty_received ?? body.qtyReceived ?? 100),
        moisture_result: String(body.moisture_result ?? body.moistureResult ?? '<= 8.5%'),
        volatile_oil: String(body.volatile_oil ?? body.volatileOil ?? '2.8% v/w'),
        aflatoxin: String(body.aflatoxin ?? 'Not Detected (< 2 ppb)'),
        micro_status: String(body.micro_status ?? body.microStatus ?? 'PASS · NABL Lab'),
        quality_status: String(body.quality_status ?? body.qualityStatus ?? 'Approved'),
        coa_url: String(body.coa_url ?? body.coaUrl ?? ''),
        coa_filename: String(body.coa_filename ?? body.coaFilename ?? ''),
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { batch: data }, 201);
    }

    const batchPatch = path.match(/^\/batches\/(\d+)$/);
    if (batchPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'production', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const safePatch: Record<string, unknown> = {};
      const mapFields: Record<string, string> = {
        coa_url: 'coa_url', coaUrl: 'coa_url',
        coa_filename: 'coa_filename', coaFilename: 'coa_filename',
        quality_status: 'quality_status', qualityStatus: 'quality_status',
        moisture_result: 'moisture_result', moistureResult: 'moisture_result',
        micro_status: 'micro_status', microStatus: 'micro_status',
        expiry_date: 'expiry_date', expiryDate: 'expiry_date',
        qty_remaining: 'qty_remaining', qtyRemaining: 'qty_remaining',
      };
      for (const [k, col] of Object.entries(mapFields)) {
        if (body[k] !== undefined) safePatch[col] = body[k];
      }
      const { data, error } = await service.from('inventory_batches').update(safePatch).eq('id', Number(batchPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { batch: data });
    }

    // -------------------------------------------------------------------------
    // 5. CUSTOMERS, B2B KYC & RFQs, BLENDS, PAYMENTS, OFFERS, SUPPORT, SUBSCRIPTIONS
    // -------------------------------------------------------------------------
    if (path === '/customers' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'customers', 'view')) return jsonErr(req, 403, 'Forbidden');
      const [{ data: profiles }, { data: orders }] = await Promise.all([
        service.from('profiles').select('*').eq('is_staff', false).order('created_at', { ascending: false }),
        service.from('orders').select('user_id, total, payment_status'),
      ]);
      const stats = new Map<string, { count: number; spent: number }>();
      for (const o of orders || []) {
        const cur = stats.get(o.user_id) || { count: 0, spent: 0 };
        cur.count += 1;
        if (o.payment_status === 'Paid') cur.spent += Number(o.total || 0);
        stats.set(o.user_id, cur);
      }
      return jsonOk(req, {
        customers: (profiles || []).map((p: Record<string, unknown>) => {
          const s = stats.get(String(p.id)) || { count: 0, spent: 0 };
          return { ...p, total_orders: s.count, total_spending: Number(s.spent.toFixed(2)) };
        }),
      });
    }

    const custPatch = path.match(/^\/customers\/([^/]+)$/);
    if (custPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'customers', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const status = body.status === 'suspended' ? 'suspended' : 'active';
      const { data, error } = await service.from('profiles').update({ status }).eq('id', custPatch[1]).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'customer.status', 'profile', custPatch[1], { status }, req);
      return jsonOk(req, { customer: data });
    }

    if (path === '/b2b' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'customers', 'view')) return jsonErr(req, 403, 'Forbidden');
      const [{ data: businesses }, { data: requests }] = await Promise.all([
        service.from('b2b_businesses').select('*').order('created_at', { ascending: false }),
        service.from('b2b_requests').select('*').order('created_at', { ascending: false }),
      ]);
      return jsonOk(req, { businesses: businesses || [], requests: requests || [] });
    }

    const b2bBizPatch = path.match(/^\/b2b\/businesses\/([^/]+)$/);
    if (b2bBizPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'customers', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('b2b_businesses').update({
        ...(body.kyc_status ? { kyc_status: body.kyc_status } : {}),
        ...(body.pricing_tier ? { pricing_tier: body.pricing_tier } : {}),
        ...(body.rejection_reason !== undefined ? { rejection_reason: body.rejection_reason } : {}),
        ...(body.internal_notes !== undefined ? { internal_notes: body.internal_notes } : {}),
        updated_at: new Date().toISOString(),
      }).eq('id', b2bBizPatch[1]).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'b2b.kyc_update', 'b2b_business', b2bBizPatch[1], body, req);
      return jsonOk(req, { business: data });
    }

    const b2bReqPatch = path.match(/^\/b2b\/requests\/([^/]+)$/);
    if (b2bReqPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'customers', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('b2b_requests').update({
        ...(body.quoted_rate !== undefined ? { quoted_rate: Number(body.quoted_rate) } : {}),
        ...(body.quoted_amount !== undefined ? { quoted_amount: Number(body.quoted_amount) } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.valid_until ? { valid_until: body.valid_until } : {}),
        ...(body.admin_notes !== undefined ? { admin_notes: body.admin_notes } : {}),
        updated_at: new Date().toISOString(),
      }).eq('id', decodeURIComponent(b2bReqPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'b2b.rfq_update', 'b2b_request', b2bReqPatch[1], body, req);
      return jsonOk(req, { request: data });
    }

    if (path === '/blends' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'blend_lab', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data: blends } = await service.from('custom_blends').select('*').order('created_at', { ascending: false });
      return jsonOk(req, {
        blends: (blends || []).map((b: Record<string, unknown>) => ({
          ...b,
          price: Number(b.calculated_price ?? 0),
        })),
      });
    }

    const blendPatch = path.match(/^\/blends\/([^/]+)$/);
    if (blendPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'blend_lab', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const approval = body.approval_status ?? body.approvalStatus;
      const prodStatus = body.production_status ?? body.productionStatus;
      const adminNotes = body.admin_notes ?? body.adminNotes;
      const { data, error } = await service.from('custom_blends').update({
        ...(approval ? { approval_status: approval } : {}),
        ...(prodStatus ? { production_status: prodStatus } : {}),
        ...(adminNotes !== undefined ? { admin_notes: adminNotes } : {}),
        updated_at: new Date().toISOString(),
      }).eq('id', blendPatch[1]).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { blend: data });
    }

    if (path === '/payments' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'sales', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data: payments } = await service
        .from('payments')
        .select('*, orders(customer_name, customer_email, payment_method, total)')
        .order('created_at', { ascending: false })
        .limit(200);
      const displayStatus = (st: string) => {
        const s = String(st || '').toLowerCase();
        if (s === 'captured' || s === 'successful' || s === 'paid') return 'Successful';
        if (s === 'refunded') return 'Refunded';
        if (s === 'failed') return 'Failed';
        if (s === 'cancelled') return 'Cancelled';
        return 'Pending';
      };
      return jsonOk(req, {
        payments: (payments || []).map((p: Record<string, unknown>) => {
          const ord = (p.orders || {}) as Record<string, unknown>;
          return {
            ...p,
            customer_name: ord.customer_name || ord.customer_email || 'Customer',
            amount: Number(p.amount_paise || 0) / 100,
            method: ord.payment_method || p.provider || 'Razorpay',
            raw_status: p.status,
            status: displayStatus(String(p.status || '')),
          };
        }),
      });
    }

    const payPatch = path.match(/^\/payments\/([^/]+)$/);
    if (payPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'sales', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const rawStatus = String(body.status || '').toLowerCase();
      const statusMap: Record<string, string> = {
        successful: 'captured',
        paid: 'captured',
        captured: 'captured',
        authorized: 'authorized',
        created: 'created',
        pending: 'created',
        failed: 'failed',
        refunded: 'refunded',
        cancelled: 'cancelled',
      };
      const dbStatus = rawStatus ? statusMap[rawStatus] || undefined : undefined;
      const refundStatus = body.refund_status ?? body.refundStatus;
      const refundAmountPaise =
        body.refund_amount_paise !== undefined
          ? Math.round(Number(body.refund_amount_paise))
          : body.refundAmount !== undefined
            ? Math.round(Number(body.refundAmount) * 100)
            : undefined;
      const { data, error } = await service.from('payments').update({
        ...(dbStatus ? { status: dbStatus } : {}),
        ...(refundStatus ? { refund_status: String(refundStatus) } : {}),
        ...(refundAmountPaise !== undefined ? { refund_amount_paise: Math.max(0, refundAmountPaise) } : {}),
        updated_at: new Date().toISOString(),
      }).eq('id', payPatch[1]).select('*').single();
      if (error) return jsonErr(req, 400, error.message);

      if (data?.order_id && (dbStatus === 'captured' || dbStatus === 'refunded')) {
        await service
          .from('orders')
          .update({
            payment_status: dbStatus === 'captured' ? 'Paid' : 'Refunded',
            updated_at: new Date().toISOString(),
          })
          .eq('id', data.order_id);
      }
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'payment.admin_update', 'payment', payPatch[1], body, req);
      return jsonOk(req, { payment: data });
    }

    if (path === '/offers' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'sales', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data: offers } = await service.from('offers').select('*').order('created_at', { ascending: false });
      return jsonOk(req, { offers: offers || [] });
    }

    if (path === '/offers' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'sales', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const rawType = String(body.discount_type ?? body.discountType ?? 'percent').toLowerCase();
      const { data, error } = await service.from('offers').insert({
        code: String(body.code || '').trim().toUpperCase(),
        title: String(body.title || ''),
        discount_type: rawType === 'flat' || rawType === 'fixed' ? 'flat' : 'percent',
        discount_value: Number(body.discount_value ?? body.discountValue ?? 10),
        min_order_value: Number(body.min_order_value ?? body.minOrderValue ?? 0),
        max_uses: Number(body.max_uses ?? body.maxUses ?? 1000),
        active: body.active !== false,
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { offer: data }, 201);
    }

    const offerPatch = path.match(/^\/offers\/(\d+)$/);
    if (offerPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'sales', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('offers').update({ active: Boolean(body.active) }).eq('id', Number(offerPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { offer: data });
    }

    if (path === '/support' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'notifications', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data: tickets } = await service.from('support_tickets').select('*').order('created_at', { ascending: false });
      return jsonOk(req, { tickets: tickets || [] });
    }

    const supPatch = path.match(/^\/support\/([^/]+)$/);
    if (supPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'notifications', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data: cur } = await service.from('support_tickets').select('replies').eq('id', decodeURIComponent(supPatch[1])).single();
      const replies = Array.isArray(cur?.replies) ? [...cur.replies] : [];
      const replyMsg = String(body.reply ?? body.replyText ?? '').trim();
      if (replyMsg) replies.push({ sender: ctx.email, author: ctx.email, message: replyMsg, text: replyMsg, at: new Date().toISOString() });
      const internalNotes = body.internal_notes ?? body.internalNotes;
      const { data, error } = await service.from('support_tickets').update({
        ...(body.status ? { status: body.status } : {}),
        ...(internalNotes !== undefined ? { internal_notes: String(internalNotes) } : {}),
        replies,
        assigned_admin_id: ctx.userId,
        updated_at: new Date().toISOString(),
      }).eq('id', decodeURIComponent(supPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);

      // Notify the customer immediately in public.user_notifications when Admin replies or updates status
      if (replyMsg || body.status) {
        let recipientUserId = data?.user_id || null;
        if (!recipientUserId && data?.email) {
          const { data: prof } = await service
            .from('profiles')
            .select('id')
            .ilike('email', String(data.email).trim())
            .maybeSingle();
          recipientUserId = prof?.id || null;
        }
        if (recipientUserId) {
          const ticketLabel = String(data?.subject || data?.id || 'Support Request').slice(0, 100);
          const statusLabel = String(body.status || data?.status || '').trim();
          const notifTitle = replyMsg
            ? `Support Reply — ${ticketLabel}`
            : `Support Ticket #${data.id} ${statusLabel || 'Updated'}`;
          const notifDesc = replyMsg
            ? `Blendsy Support replied: "${replyMsg}"${statusLabel ? ` (Status: ${statusLabel})` : ''}`
            : `Your support ticket "${ticketLabel}" status was updated to ${statusLabel || 'Updated'}.`;
          const dest = String(data?.source || '').toUpperCase() === 'B2B' ? 'Business Support Centre' : 'Help & support';
          await service.from('user_notifications').insert({
            user_id: recipientUserId,
            title: notifTitle.slice(0, 160),
            description: notifDesc.slice(0, 500),
            type: 'support',
            destination: dest,
            is_read: false,
          });
        }
      }

      return jsonOk(req, { ticket: data });
    }

    if (path === '/subscriptions' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'sales', 'view')) return jsonErr(req, 403, 'Forbidden');
      const [{ data: plans }, { data: subscriptions }, { data: profs }] = await Promise.all([
        service.from('subscription_plans').select('*').order('duration_months', { ascending: true }),
        service.from('subscriptions').select('*, subscription_deliveries(*)').order('created_at', { ascending: false }),
        service.from('profiles').select('id, name, email'),
      ]);
      const profMap = new Map<string, { name: string; email: string }>();
      for (const p of profs || []) profMap.set(String(p.id), { name: p.name || '', email: p.email || '' });
      const enrichedSubs = (subscriptions || []).map((s: Record<string, unknown>) => {
        const pr = profMap.get(String(s.user_id)) || { name: '', email: '' };
        return {
          ...s,
          customer_name: pr.name || pr.email || 'Subscriber',
          customer_email: pr.email || '',
        };
      });
      const activeSubs = enrichedSubs.filter((s: Record<string, unknown>) => s.status === 'Active');
      const summary = {
        totalSubscriptions: enrichedSubs.length,
        activeCount: activeSubs.length,
        pausedCount: enrichedSubs.filter((s: Record<string, unknown>) => s.status === 'Paused').length,
        cancelledCount: enrichedSubs.filter((s: Record<string, unknown>) => s.status === 'Cancelled').length,
        recurringRunRate: Number(activeSubs.reduce((sum: number, s: Record<string, unknown>) => sum + Number(s.cycle_total || 0), 0).toFixed(2)),
      };
      return jsonOk(req, { plans: plans || [], subscriptions: enrichedSubs, summary });
    }

    const subPlanPatch = path.match(/^\/subscriptions\/plans\/(\d+)$/);
    if (subPlanPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'sales', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const safePlan: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.name !== undefined) safePlan.name = String(body.name).trim();
      if ((body.duration_months ?? body.durationMonths) !== undefined) {
        safePlan.duration_months = Math.max(1, Number(body.duration_months ?? body.durationMonths));
      }
      if ((body.discount_percent ?? body.discountPercent) !== undefined) {
        safePlan.discount_percent = Math.max(0, Math.min(90, Number(body.discount_percent ?? body.discountPercent)));
      }
      if ((body.default_frequency ?? body.defaultFrequency) !== undefined) {
        safePlan.default_frequency = String(body.default_frequency ?? body.defaultFrequency);
      }
      if (body.description !== undefined) safePlan.description = String(body.description);
      if (body.active !== undefined) safePlan.active = Boolean(body.active);
      const { data, error } = await service.from('subscription_plans').update(safePlan).eq('id', Number(subPlanPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { plan: data });
    }

    const subStatusPatch = path.match(/^\/subscriptions\/([^/]+)$/);
    if (subStatusPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'sales', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('subscriptions').update({ status: String(body.status) }).eq('id', subStatusPatch[1]).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { subscription: data });
    }

    // -------------------------------------------------------------------------
    // 6. CREATORS HUB
    // -------------------------------------------------------------------------
    if (path === '/creators/overview' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'recipes', 'view')) return jsonErr(req, 403, 'Forbidden');
      const [{ data: creators }, { data: submissions }, { data: commissions }, { data: events }] = await Promise.all([
        service.from('creators').select('*').order('created_at', { ascending: false }),
        service.from('creator_product_submissions').select('*').order('updated_at', { ascending: false }),
        service.from('creator_commissions').select('*').order('created_at', { ascending: false }),
        service.from('creator_analytics_events').select('*').order('created_at', { ascending: false }).limit(500),
      ]);
      const cList = creators || [];
      const sList = submissions || [];
      const cmList = commissions || [];
      const kpis = {
        totalCreators: cList.length,
        activeCreators: cList.filter(
          (c: any) =>
            String(c.account_status || 'active').toLowerCase() === 'active' &&
            String(c.approval_status || 'approved').toLowerCase() === 'approved'
        ).length,
        newApplications: cList.filter(
          (c: any) => String(c.approval_status || '').toLowerCase() === 'pending'
        ).length,
        pendingSubmissions: sList.filter((s: any) => ['Submitted', 'Under Review'].includes(String(s.status))).length,
        approvedProducts: sList.filter((s: any) => ['Approved', 'Published'].includes(String(s.status))).length,
        publishedProducts: sList.filter((s: any) => String(s.status) === 'Published').length,
        totalCreatorSales: cmList.reduce((sum: number, cm: any) => sum + Number(cm.gross_amount || 0), 0),
        totalCommissions: cmList.reduce((sum: number, cm: any) => sum + Number(cm.commission_amount || 0), 0),
        revenueGrowthPct: 0,
      };
      return jsonOk(req, { creators: cList, submissions: sList, commissions: cmList, events: events || [], kpis });
    }

    if (path === '/creators/submissions' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'recipes', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data } = await service.from('creator_product_submissions').select('*, product_approval_history(*)').order('updated_at', { ascending: false });
      return jsonOk(req, { submissions: data || [] });
    }

    if (path === '/creators' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'recipes', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const rawToken = `CRT-INV-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const tokenHash = await sha256Hex(rawToken);
      const { data, error } = await service.from('creators').insert({
        name: String(body.name || '').trim(),
        handle: String(body.handle || '').startsWith('@') ? body.handle : `@${body.handle}`,
        email: String(body.email || '').trim().toLowerCase(),
        speciality: String(body.speciality || ''),
        location: String(body.location || ''),
        bio: String(body.bio || ''),
        commission_rate: Number(body.commission_rate ?? 10),
        approval_status: 'approved',
        account_status: 'active',
        verified_email: body.verifiedEmail !== false,
        invitation_status: 'invited',
        invite_token_hash: tokenHash,
        invited_at: new Date().toISOString(),
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'creator.create', 'creator', data.id, { email: data.email }, req);
      return jsonOk(req, { creator: data, inviteToken: rawToken }, 201);
    }

    const creatorInvite = path.match(/^\/creators\/([^/]+)\/invite$/);
    if (creatorInvite && method === 'POST') {
      if (!hasStaffPermission(ctx, 'recipes', 'create')) return jsonErr(req, 403, 'Forbidden');
      const rawToken = `CRT-INV-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const tokenHash = await sha256Hex(rawToken);
      const { data, error } = await service.from('creators').update({
        invitation_status: 'invited',
        invite_token_hash: tokenHash,
        invited_at: new Date().toISOString(),
      }).eq('id', creatorInvite[1]).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { creator: data, inviteToken: rawToken });
    }

    const creatorSubPatch = path.match(/^\/creators\/submissions\/(\d+)$/);
    if (creatorSubPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'recipes', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const subId = Number(creatorSubPatch[1]);
      const body = await req.json();
      const { data: sub } = await service.from('creator_product_submissions').select('*').eq('id', subId).single();
      if (!sub) return jsonErr(req, 404, 'Submission not found.');

      const nextStatus = String(body.status || sub.status);
      const rawApprovedPrice = body.approved_price ?? body.approvedPrice;
      const rawAdminFeedback = body.admin_feedback ?? body.adminFeedback;
      const rawRejectionReason = body.rejection_reason ?? body.rejectionReason;
      let publishedProductId = sub.published_product_id;

      if ((nextStatus === 'Published' || nextStatus === 'Approved') && !publishedProductId) {
        const price = Number(rawApprovedPrice ?? sub.approved_price ?? sub.suggested_price ?? 199);
        const { data: createdProd } = await service.from('products').insert({
          sku: `BL-CRT-${sub.id}`,
          name: String(body.name || sub.name),
          kind: String(body.category || sub.category || 'Regional & Traditional'),
          description: String(body.description || sub.description),
          primary_image_url: Array.isArray(sub.images) && sub.images[0] ? String(sub.images[0]) : '',
          base_price: price,
          published: nextStatus === 'Published',
          source_type: 'creator',
          creator_id: sub.creator_id,
          creator_name: sub.creator_name,
          submission_id: sub.id,
        }).select('*').single();

        if (createdProd) {
          publishedProductId = createdProd.id;
          await service.from('inventory').insert({ product_id: createdProd.id, stock_qty: 40, min_stock_level: 10 });
          await service.from('product_variants').insert([
            { product_id: createdProd.id, pack_label: '100 g', weight_grams: 100, price, is_default: true },
            { product_id: createdProd.id, pack_label: '250 g', weight_grams: 250, price: Number((price * 2.35).toFixed(2)) },
          ]);
        }
      } else if (nextStatus === 'Published' && publishedProductId) {
        await service.from('products').update({ published: true, updated_at: new Date().toISOString() }).eq('id', publishedProductId);
      }

      const { data: updated, error } = await service.from('creator_product_submissions').update({
        status: nextStatus,
        approved_price: rawApprovedPrice !== undefined ? Number(rawApprovedPrice) : sub.approved_price,
        admin_feedback: rawAdminFeedback !== undefined ? String(rawAdminFeedback) : sub.admin_feedback,
        rejection_reason: rawRejectionReason !== undefined ? String(rawRejectionReason) : sub.rejection_reason,
        published_product_id: publishedProductId,
        reviewed_by: ctx.userId,
        updated_at: new Date().toISOString(),
      }).eq('id', subId).select('*').single();
      if (error) return jsonErr(req, 400, error.message);

      await service.from('product_approval_history').insert({
        submission_id: subId,
        from_status: sub.status,
        to_status: nextStatus,
        actor_type: 'admin',
        actor_email: ctx.email,
        comment: String(rawAdminFeedback || rawRejectionReason || `Status updated to ${nextStatus}`),
      });

      let recipientCreatorUid = sub.creator_user_id || null;
      if (!recipientCreatorUid && sub.creator_id) {
        const { data: crOwner } = await service
          .from('creators')
          .select('user_id')
          .eq('id', sub.creator_id)
          .maybeSingle();
        recipientCreatorUid = crOwner?.user_id || null;
      }
      if (recipientCreatorUid) {
        try {
          await service.from('user_notifications').insert({
            user_id: recipientCreatorUid,
            title: `Product ${nextStatus} — ${sub.name}`.slice(0, 160),
            description:
              nextStatus === 'Published' || nextStatus === 'Approved'
                ? `Your product "${sub.name}" has been ${nextStatus.toLowerCase()} by Admin!`
                : `Admin updated "${sub.name}" to ${nextStatus}.${rawAdminFeedback || rawRejectionReason ? ` Note: ${rawAdminFeedback || rawRejectionReason}` : ''}`,
            type: 'creator_submission',
            destination: 'Product Submissions',
            is_read: false,
          });
        } catch {
          // Non-blocking notification
        }
      }
      return jsonOk(req, { submission: updated });
    }

    const creatorPatch = path.match(/^\/creators\/([^/]+)$/);
    if (creatorPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'recipes', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const nextApproval = body.approval_status ?? body.approvalStatus;
      const rawAccount = body.account_status ?? body.accountStatus;
      const nextAccount = rawAccount === 'deactivated' ? 'suspended' : rawAccount;
      const nextRate = body.commission_rate ?? body.commissionRate;
      const nextRej = body.rejection_reason ?? body.rejectionReason;
      const nextNotes = body.admin_notes ?? body.adminNotes;

      const patchFields: Record<string, unknown> = {
        ...(nextApproval ? { approval_status: nextApproval } : {}),
        ...(nextAccount ? { account_status: nextAccount } : {}),
        ...(nextRate !== undefined ? { commission_rate: Number(nextRate) } : {}),
        ...(nextRej !== undefined ? { rejection_reason: nextRej } : {}),
        ...(nextNotes !== undefined ? { admin_notes: nextNotes } : {}),
        updated_at: new Date().toISOString(),
      };
      if (nextApproval === 'approved') {
        patchFields.account_status = nextAccount || 'active';
        patchFields.verified_email = true;
        patchFields.invitation_status = 'accepted';
      }

      const { data: updated, error } = await service
        .from('creators')
        .update(patchFields)
        .eq('id', creatorPatch[1])
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);

      if (updated?.user_id) {
        if (updated.approval_status === 'approved' && updated.account_status === 'active') {
          await service.from('user_roles').upsert({ user_id: updated.user_id, role: 'creator', granted_by: ctx.userId }, { onConflict: 'user_id,role' });
          try {
            await service.from('user_notifications').insert({
              user_id: updated.user_id,
              title: 'Creator Application Approved!',
              message: 'Welcome to Blendsy Creators! Admin has approved your profile — your Creator Workspace (D2C | Creator | B2B) is now unlocked.',
              type: 'creator_approved',
              destination: 'Creator Dashboard',
              is_read: false,
            });
          } catch {
            // Non-blocking notification
          }
        } else if (updated.account_status === 'revoked' || updated.account_status === 'suspended' || updated.approval_status === 'rejected') {
          await service.from('user_roles').delete().eq('user_id', updated.user_id).eq('role', 'creator');
          if (updated.approval_status === 'rejected') {
            try {
              await service.from('user_notifications').insert({
                user_id: updated.user_id,
                title: 'Creator Application Update',
                message: updated.rejection_reason
                  ? `Your creator application was not approved: ${updated.rejection_reason}`
                  : 'Your creator application was not approved at this time.',
                type: 'creator_rejected',
                destination: 'Home',
                is_read: false,
              });
            } catch {
              // Non-blocking notification
            }
          }
        }
      }
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'creator.update', 'creator', creatorPatch[1], patchFields, req);
      return jsonOk(req, { creator: updated });
    }

    // -------------------------------------------------------------------------
    // 7. CONTENT STUDIO, EDITORIAL CMS & STORE SETTINGS
    // -------------------------------------------------------------------------
    const sanitizeBannerPayload = (body: Record<string, unknown>, isInsert = false) => {
      const out: Record<string, unknown> = { updated_by: ctx.email };
      if (!isInsert) out.updated_at = new Date().toISOString();
      const pairs: [string, string][] = [
        ['portal', 'portal'], ['placement', 'placement'], ['title', 'title'], ['subtitle', 'subtitle'],
        ['ctaText', 'cta_text'], ['cta_text', 'cta_text'],
        ['ctaTarget', 'cta_target'], ['cta_target', 'cta_target'],
        ['desktopImage', 'desktop_image'], ['desktop_image', 'desktop_image'],
        ['mobileImage', 'mobile_image'], ['mobile_image', 'mobile_image'],
        ['videoUrl', 'video_url'], ['video_url', 'video_url'],
        ['deviceTarget', 'device_target'], ['device_target', 'device_target'],
        ['bgColor', 'bg_color'], ['bg_color', 'bg_color'],
        ['textAlign', 'text_align'], ['text_align', 'text_align'],
        ['imagePosition', 'image_position'], ['image_position', 'image_position'],
        ['altText', 'alt_text'], ['alt_text', 'alt_text'],
        ['status', 'status'],
      ];
      for (const [k, col] of pairs) {
        if (body[k] !== undefined) out[col] = body[k];
      }
      if (body.priority !== undefined) out.priority = Number(body.priority) || 10;
      const startsAt = body.starts_at ?? body.startsAt;
      if (startsAt !== undefined) out.starts_at = startsAt ? String(startsAt) : null;
      const endsAt = body.ends_at ?? body.endsAt;
      if (endsAt !== undefined) out.ends_at = endsAt ? String(endsAt) : null;
      if (out.status === 'live') out.published_at = new Date().toISOString();
      return out;
    };

    if (path === '/content/banners' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'settings', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data } = await service.from('content_banners').select('*, content_banner_versions(*)').order('priority', { ascending: true });
      return jsonOk(req, {
        banners: (data || []).map((b: Record<string, unknown>) => ({
          ...b,
          versions: Array.isArray(b.content_banner_versions) ? b.content_banner_versions : [],
        })),
      });
    }
    if (path === '/content/banners' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'settings', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('content_banners').insert(sanitizeBannerPayload(body, true)).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await service.from('content_banner_versions').insert({ banner_id: data.id, version_number: 1, snapshot: data, status: data.status, saved_by: ctx.email });
      return jsonOk(req, { banner: data }, 201);
    }
    const banRestore = path.match(/^\/content\/banners\/(\d+)\/restore$/);
    if (banRestore && method === 'POST') {
      if (!hasStaffPermission(ctx, 'settings', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const bannerId = Number(banRestore[1]);
      const body = await req.json();
      const { data: vers } = await service
        .from('content_banner_versions')
        .select('*')
        .eq('banner_id', bannerId)
        .order('version_number', { ascending: false });
      const targetVer = body.versionId
        ? (vers || []).find((v: Record<string, unknown>) => Number(v.id) === Number(body.versionId))
        : (vers || [])[0];
      if (!targetVer || !targetVer.snapshot) return jsonErr(req, 404, 'Banner version not found.');
      const snap = targetVer.snapshot as Record<string, unknown>;
      const patch = sanitizeBannerPayload({ ...snap, status: body.publishRestored ? 'live' : snap.status }, false);
      const { data, error } = await service.from('content_banners').update(patch).eq('id', bannerId).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { banner: data, restoredFromVersion: targetVer.version_number });
    }
    const banPatch = path.match(/^\/content\/banners\/(\d+)$/);
    if (banPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'settings', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('content_banners').update(sanitizeBannerPayload(body, false)).eq('id', Number(banPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { banner: data });
    }
    if (banPatch && method === 'DELETE') {
      if (!hasStaffPermission(ctx, 'settings', 'delete')) return jsonErr(req, 403, 'Forbidden');
      await service.from('content_banners').delete().eq('id', Number(banPatch[1]));
      return jsonOk(req, { ok: true });
    }

    const sanitizeCollectionPayload = (body: Record<string, unknown>, isInsert = false) => {
      const out: Record<string, unknown> = { updated_by: ctx.email };
      if (!isInsert) out.updated_at = new Date().toISOString();
      if (body.title !== undefined) out.title = String(body.title).trim();
      const colType = body.collection_type ?? body.collectionType;
      if (colType !== undefined) out.collection_type = String(colType);
      if (body.portal !== undefined) out.portal = String(body.portal);
      if (body.subtitle !== undefined) out.subtitle = String(body.subtitle);
      if (body.status !== undefined) out.status = String(body.status);
      if (body.priority !== undefined) out.priority = Number(body.priority) || 10;
      const startsAt = body.starts_at ?? body.startsAt;
      if (startsAt !== undefined) out.starts_at = startsAt ? String(startsAt) : null;
      const endsAt = body.ends_at ?? body.endsAt;
      if (endsAt !== undefined) out.ends_at = endsAt ? String(endsAt) : null;
      if (Array.isArray(body.items)) out.items = body.items;
      return out;
    };

    if (path === '/content/collections' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'settings', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data } = await service.from('merchandising_collections').select('*').order('priority', { ascending: true });
      return jsonOk(req, { collections: data || [] });
    }
    if (path === '/content/collections' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'settings', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('merchandising_collections').insert(sanitizeCollectionPayload(body, true)).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { collection: data }, 201);
    }
    const colPatch = path.match(/^\/content\/collections\/(\d+)$/);
    if (colPatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'settings', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('merchandising_collections').update(sanitizeCollectionPayload(body, false)).eq('id', Number(colPatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { collection: data });
    }

    const sanitizeEditorialPayload = (body: Record<string, unknown>, isInsert = false) => {
      const out: Record<string, unknown> = {};
      if (!isInsert) out.updated_at = new Date().toISOString();
      if (body.title !== undefined) out.title = String(body.title).trim();
      if (isInsert) {
        const baseSlug = String(body.slug || body.title || 'story')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);
        out.slug = `${baseSlug || 'story'}-${Date.now().toString(36)}`;
        out.author = ctx.profile.name || ctx.email || 'Blendsy Editorial';
      } else if (body.slug) {
        out.slug = String(body.slug).trim();
      }
      if (body.category !== undefined) out.category = String(body.category);
      if (body.intro !== undefined) out.intro = String(body.intro);
      if (body.content !== undefined) out.content = String(body.content);
      const cover = body.cover_image_url ?? body.coverImage;
      if (cover !== undefined) out.cover_image_url = String(cover);
      const vid = body.video_url ?? body.videoUrl;
      if (vid !== undefined) out.video_url = String(vid);
      const feat = body.featured_ingredients ?? body.featuredIngredients;
      if (Array.isArray(feat)) out.featured_ingredients = feat;
      const rec = body.related_recipes ?? body.relatedRecipes;
      if (Array.isArray(rec)) out.related_recipes = rec;
      const relProd = body.related_product_ids ?? body.relatedProductIds;
      if (Array.isArray(relProd)) out.related_product_ids = relProd;
      const cta = body.collection_cta ?? body.collectionCta;
      if (cta !== undefined) out.collection_cta = String(cta);
      if (body.status !== undefined) {
        out.status = String(body.status);
        if (out.status === 'published') out.published_at = new Date().toISOString();
      }
      const sched = body.scheduled_at ?? body.scheduledAt;
      if (sched !== undefined) out.scheduled_at = sched ? String(sched) : null;
      return out;
    };

    const formatEditorialRow = (s: Record<string, unknown>) => ({
      ...s,
      coverImage: s.cover_image_url || '',
      videoUrl: s.video_url || '',
      featuredIngredients: Array.isArray(s.featured_ingredients) ? s.featured_ingredients : [],
      relatedRecipes: Array.isArray(s.related_recipes) ? s.related_recipes : [],
      relatedProductIds: Array.isArray(s.related_product_ids) ? s.related_product_ids : [],
      collectionCta: s.collection_cta || 'Shop This Collection',
      scheduledAt: s.scheduled_at || '',
    });

    if (path === '/editorial' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'settings', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data } = await service.from('editorial_stories').select('*').order('updated_at', { ascending: false });
      return jsonOk(req, { stories: (data || []).map((s: Record<string, unknown>) => formatEditorialRow(s)) });
    }
    if (path === '/editorial' && method === 'POST') {
      if (!hasStaffPermission(ctx, 'settings', 'create')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('editorial_stories').insert(sanitizeEditorialPayload(body, true)).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { story: formatEditorialRow(data) }, 201);
    }
    const edMatch = path.match(/^\/editorial\/(\d+)$/);
    if (edMatch && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'settings', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const { data, error } = await service.from('editorial_stories').update(sanitizeEditorialPayload(body, false)).eq('id', Number(edMatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { story: formatEditorialRow(data) });
    }
    if (edMatch && method === 'DELETE') {
      if (!hasStaffPermission(ctx, 'settings', 'delete')) return jsonErr(req, 403, 'Forbidden');
      await service.from('editorial_stories').delete().eq('id', Number(edMatch[1]));
      return jsonOk(req, { ok: true });
    }

    if (path === '/settings' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'settings', 'view')) return jsonErr(req, 403, 'Forbidden');
      const { data } = await service.from('store_settings').select('*');
      const map: Record<string, unknown> = {};
      for (const row of data || []) map[row.key] = row.value;
      return jsonOk(req, { settings: map });
    }
    if (path === '/settings' && method === 'PATCH') {
      if (!hasStaffPermission(ctx, 'settings', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const body = await req.json();
      const key = String(body.key || 'general');
      if (['security', 'tax', 'payments'].includes(key) && !ctx.isSuperAdmin) {
        return jsonErr(req, 403, 'Only Super Administrators can modify security, tax, or payment settings.');
      }
      const { data, error } = await service.from('store_settings').upsert({
        key,
        value: body.value || {},
        updated_by: ctx.email,
        updated_at: new Date().toISOString(),
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'settings.update', 'store_settings', key, {}, req);
      return jsonOk(req, { setting: data });
    }

    // -------------------------------------------------------------------------
    // 8. STAFF MANAGEMENT, ROLES & AUDIT LOGS
    // -------------------------------------------------------------------------
    const formatStaffRow = (s: Record<string, unknown>) => {
      const roleObj = (s.staff_roles || null) as { id?: number; name?: string; permissions?: Record<string, unknown> } | null;
      return {
        ...s,
        active: s.status !== 'suspended' && s.status !== 'inactive',
        employeeId: s.employee_id || '',
        roleId: s.staff_role_id || roleObj?.id || null,
        roleName: roleObj?.name || 'Staff',
        role: roleObj?.name || 'staff',
        avatar: s.avatar_url || '',
        joiningDate: s.joining_date || String(s.created_at || '').slice(0, 10),
        permissions:
          s.custom_permissions && Object.keys(s.custom_permissions as Record<string, unknown>).length > 0
            ? s.custom_permissions
            : roleObj?.permissions || {},
      };
    };

    if (path === '/users' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'staff_management', 'view')) return jsonErr(req, 403, 'Forbidden');
      const [{ data: admins }, { data: logs }] = await Promise.all([
        service.from('profiles').select('*, staff_roles(name)').eq('is_staff', true).order('created_at', { ascending: false }),
        service.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
      ]);
      const formattedAdmins = (admins || []).map((a: Record<string, unknown>) => formatStaffRow(a));
      const formattedLogs = (logs || []).map((l: Record<string, unknown>) => ({
        ...l,
        admin_email: l.actor_email || 'Admin',
      }));
      return jsonOk(req, { users: formattedAdmins, admins: formattedAdmins, logs: formattedLogs });
    }

    if (path === '/users' && method === 'POST') {
      if (!ctx.isSuperAdmin && !hasStaffPermission(ctx, 'staff_management', 'create')) {
        return jsonErr(req, 403, 'Forbidden');
      }
      const body = await req.json();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || password.length < 6) return jsonErr(req, 400, 'Valid email and password (min 6 chars) are required.');
      const { data: authCreated, error: authErr } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: String(body.name || email) },
      });
      if (authErr || !authCreated?.user) return jsonErr(req, 400, authErr?.message || 'Unable to create admin user.');
      const uid = authCreated.user.id;
      const empId = `EMP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
      await service.from('profiles').upsert({
        id: uid,
        email,
        name: String(body.name || email),
        is_staff: true,
        status: 'active',
        employee_id: empId,
        department: 'Operations',
        designation: String(body.role || 'ops'),
      });
      const roleVal = body.role === 'super_admin' && ctx.isSuperAdmin ? 'super_admin' : 'staff';
      await service.from('user_roles').upsert({ user_id: uid, role: roleVal, granted_by: ctx.userId }, { onConflict: 'user_id,role' });
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'admin_user.create', 'profile', uid, { email }, req);
      return jsonOk(req, { id: uid, email, employee_id: empId }, 201);
    }

    if (path === '/staff/overview' && method === 'GET') {
      if (!hasStaffPermission(ctx, 'staff_management', 'view')) return jsonErr(req, 403, 'Forbidden');
      const [{ data: staff }, { data: roles }, { data: tasks }, { data: loginHistory }, { data: auditLogs }] = await Promise.all([
        service.from('profiles').select('*, staff_roles(id, name, permissions)').eq('is_staff', true).order('created_at', { ascending: false }),
        service.from('staff_roles').select('*').order('id', { ascending: true }),
        service.from('staff_tasks').select('*').order('created_at', { ascending: false }),
        service.from('staff_login_history').select('*').order('created_at', { ascending: false }).limit(100),
        service.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      const formattedStaff = (staff || []).map((s: Record<string, unknown>) => formatStaffRow(s));
      const nextNum = String(formattedStaff.length + 1).padStart(3, '0');
      return jsonOk(req, {
        staff: formattedStaff,
        roles: roles || [],
        tasks: tasks || [],
        loginHistory: loginHistory || [],
        auditLogs: (auditLogs || []).map((l: Record<string, unknown>) => ({ ...l, admin_email: l.actor_email || 'Admin' })),
        nextEmployeeId: `EMP-${new Date().getFullYear()}-${nextNum}`,
      });
    }

    if (path === '/staff' && method === 'POST') {
      if (!ctx.isSuperAdmin && !hasStaffPermission(ctx, 'staff_management', 'create')) {
        return jsonErr(req, 403, 'Forbidden');
      }
      const body = await req.json();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || password.length < 8) return jsonErr(req, 400, 'Valid email and password (min 8 chars) are required.');

      const customPerms = body.custom_permissions ?? body.permissions;
      if (customPerms && Object.keys(customPerms).length > 0 && !ctx.isSuperAdmin) {
        return jsonErr(req, 403, 'Only Super Administrators can assign custom permission overrides.');
      }

      const { data: authCreated, error: authErr } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: String(body.name || '') },
      });
      if (authErr || !authCreated?.user) return jsonErr(req, 400, authErr?.message || 'Unable to create auth user.');

      const uid = authCreated.user.id;
      const empId = String(body.employee_id ?? body.employeeId ?? `EMP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`).trim();
      const roleId = body.role_id ?? body.roleId;
      await service.from('profiles').upsert({
        id: uid,
        email,
        name: String(body.name || email),
        phone: String(body.phone || ''),
        avatar_url: String(body.avatar || ''),
        is_staff: true,
        status: 'active',
        employee_id: empId,
        department: String(body.department || 'Operations'),
        designation: String(body.designation || 'Executive'),
        staff_role_id: roleId ? Number(roleId) : null,
        custom_permissions: (ctx.isSuperAdmin || hasStaffPermission(ctx, 'staff_management', 'create')) && customPerms ? customPerms : {},
      });

      await service.from('user_roles').upsert({ user_id: uid, role: 'staff', granted_by: ctx.userId }, { onConflict: 'user_id,role' });
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'staff.create', 'profile', uid, { email, empId }, req);
      return jsonOk(req, { id: uid, email, employee_id: empId }, 201);
    }

    if (path === '/staff/roles' && method === 'POST') {
      if (!ctx.isSuperAdmin) return jsonErr(req, 403, 'Only Super Administrators can create RBAC roles.');
      const body = await req.json();
      const { data, error } = await service.from('staff_roles').insert({
        name: String(body.name || '').trim(),
        description: String(body.description || ''),
        permissions: body.permissions || {},
        created_by: ctx.email,
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { role: data }, 201);
    }

    const roleMatch = path.match(/^\/staff\/roles\/(\d+)$/);
    if (roleMatch && method === 'PATCH') {
      if (!ctx.isSuperAdmin) return jsonErr(req, 403, 'Only Super Administrators can edit RBAC roles.');
      const body = await req.json();
      const { data, error } = await service.from('staff_roles').update({
        ...(body.name ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.permissions ? { permissions: body.permissions } : {}),
        updated_at: new Date().toISOString(),
      }).eq('id', Number(roleMatch[1])).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { role: data });
    }

    if (roleMatch && method === 'DELETE') {
      if (!ctx.isSuperAdmin) return jsonErr(req, 403, 'Only Super Administrators can delete RBAC roles.');
      await service.from('staff_roles').delete().eq('id', Number(roleMatch[1]));
      return jsonOk(req, { ok: true });
    }

    const staffResetMatch = path.match(/^\/staff\/([^/]+)\/reset-password$/);
    if (staffResetMatch && method === 'POST') {
      if (!ctx.isSuperAdmin && !hasStaffPermission(ctx, 'staff_management', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const targetId = decodeURIComponent(staffResetMatch[1]);
      const body = await req.json();
      const newPassword = String(body.newPassword ?? body.password ?? '');
      if (newPassword.length < 8) return jsonErr(req, 400, 'New password must be at least 8 characters.');
      const { error } = await service.auth.admin.updateUserById(targetId, { password: newPassword });
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'staff.password_reset', 'profile', targetId, {}, req);
      return jsonOk(req, { ok: true });
    }

    const staffTasksMatch = path.match(/^\/staff\/([^/]+)\/tasks$/);
    if (staffTasksMatch && method === 'POST') {
      if (!hasStaffPermission(ctx, 'staff_management', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const targetId = decodeURIComponent(staffTasksMatch[1]);
      const body = await req.json();
      const { data: target } = await service.from('profiles').select('department').eq('id', targetId).maybeSingle();
      const { data, error } = await service.from('staff_tasks').insert({
        assigned_to_id: targetId,
        title: String(body.title || '').trim(),
        department: String(body.department || target?.department || 'Operations'),
        priority: String(body.priority || 'Medium'),
        status: 'Pending',
        due_date: (body.due_date ?? body.dueDate) || null,
        notes: String(body.notes || ''),
        created_by: ctx.email,
      }).select('*').single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { task: data }, 201);
    }

    const staffDetailMatch = path.match(/^\/staff\/([^/]+)$/);
    if (staffDetailMatch && method === 'GET') {
      if (!hasStaffPermission(ctx, 'staff_management', 'view')) return jsonErr(req, 403, 'Forbidden');
      const targetId = decodeURIComponent(staffDetailMatch[1]);
      const [{ data: prof }, { data: tasks }, { data: logins }, { data: logs }] = await Promise.all([
        service.from('profiles').select('*, staff_roles(id, name, permissions)').eq('id', targetId).maybeSingle(),
        service.from('staff_tasks').select('*').eq('assigned_to_id', targetId).order('created_at', { ascending: false }),
        service.from('staff_login_history').select('*').eq('user_id', targetId).order('created_at', { ascending: false }).limit(20),
        service.from('audit_logs').select('*').eq('actor_id', targetId).order('created_at', { ascending: false }).limit(30),
      ]);
      if (!prof) return jsonErr(req, 404, 'Staff member not found.');
      const formattedAct = (logs || []).map((l: Record<string, unknown>) => ({ ...l, admin_email: l.actor_email || prof.email }));
      return jsonOk(req, {
        profile: formatStaffRow(prof),
        tasks: tasks || [],
        loginHistory: logins || [],
        activity: formattedAct,
        activityLogs: formattedAct,
      });
    }

    if (staffDetailMatch && method === 'PATCH') {
      if (!ctx.isSuperAdmin && !hasStaffPermission(ctx, 'staff_management', 'edit')) return jsonErr(req, 403, 'Forbidden');
      const targetId = decodeURIComponent(staffDetailMatch[1]);
      const body = await req.json();
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.name !== undefined) updates.name = String(body.name).trim();
      if (body.phone !== undefined) updates.phone = String(body.phone).trim();
      if (body.avatar !== undefined) updates.avatar_url = String(body.avatar);
      if (body.department !== undefined) updates.department = String(body.department);
      if (body.designation !== undefined) updates.designation = String(body.designation);
      if ((body.employee_id ?? body.employeeId) !== undefined) updates.employee_id = String(body.employee_id ?? body.employeeId);
      if ((body.role_id ?? body.roleId) !== undefined) updates.staff_role_id = (body.role_id ?? body.roleId) ? Number(body.role_id ?? body.roleId) : null;
      if (typeof body.active === 'boolean') updates.status = body.active ? 'active' : 'suspended';
      if ((ctx.isSuperAdmin || hasStaffPermission(ctx, 'staff_management', 'edit')) && (body.custom_permissions ?? body.permissions) !== undefined) {
        updates.custom_permissions = body.custom_permissions ?? body.permissions;
      }
      const { data, error } = await service.from('profiles').update(updates).eq('id', targetId).select('*, staff_roles(id, name, permissions)').single();
      if (error) return jsonErr(req, 400, error.message);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'staff.update', 'profile', targetId, updates, req);
      return jsonOk(req, { staff: formatStaffRow(data) });
    }

    if (staffDetailMatch && method === 'DELETE') {
      if (!ctx.isSuperAdmin) return jsonErr(req, 403, 'Only Super Administrators can delete staff accounts.');
      const targetId = decodeURIComponent(staffDetailMatch[1]);
      if (targetId === ctx.userId) return jsonErr(req, 400, 'Cannot delete your own active admin account.');
      await service.from('staff_tasks').delete().eq('assigned_to_id', targetId);
      await service.from('user_roles').delete().eq('user_id', targetId);
      await service.from('profiles').delete().eq('id', targetId);
      await service.auth.admin.deleteUser(targetId);
      await recordAuditLog(service, { userId: ctx.userId, email: ctx.email }, 'staff.delete', 'profile', targetId, {}, req);
      return jsonOk(req, { ok: true });
    }

    return jsonErr(req, 404, `Unknown admin-ops route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
