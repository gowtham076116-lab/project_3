// Supabase Edge Function: catalog
// Public storefront catalog (live variants/prices/stock, banners, collections, editorial, creators),
// server coupon validation, server-priced custom blends, authenticated support tickets,
// creator messages, notifications, and safe analytics tracking (blocks client 'purchase' spoofing).
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient } from '../_shared/authGuard.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/catalog');
  return idx >= 0 ? url.pathname.slice(idx + '/catalog'.length) || '/' : url.pathname;
}

const PACKAGE_PRICES: Record<string, number> = {
  'Signature Glass Jar': 199,
  'Kraft Resealable Pouch': 149,
  'Chef Tin Canister': 249,
  'Bulk Refill Pack': 399,
};

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  try {
    const service = getServiceClient();
    const path = subpath(req);
    const method = req.method;

    // 1. GET /storefront — Unified public storefront feed
    if ((path === '/' || path === '/storefront') && method === 'GET') {
      const [
        { data: products },
        { data: variants },
        { data: inventory },
        { data: banners },
        { data: collections },
        { data: creators },
        { data: editorial },
        { data: plans },
      ] = await Promise.all([
        service
          .from('products')
          .select('*')
          .eq('published', true)
          .eq('archived', false)
          .order('id', { ascending: true }),
        service.from('product_variants').select('*').eq('active', true).order('weight_grams', { ascending: true }),
        service.from('inventory').select('product_id, variant_id, stock_qty, reserved_qty, min_stock_level'),
        service.from('content_banners').select('*').eq('status', 'live').order('priority', { ascending: true }),
        service.from('merchandising_collections').select('*').eq('status', 'live').order('priority', { ascending: true }),
        service.from('public_creators_view').select('*').order('created_at', { ascending: false }),
        service.from('editorial_stories').select('*').eq('status', 'published').order('published_at', { ascending: false }),
        service.from('subscription_plans').select('*').eq('active', true).order('duration_months', { ascending: true }),
      ]);

      const variantsByProduct = new Map<number, Record<string, unknown>[]>();
      for (const v of variants || []) {
        const list = variantsByProduct.get(v.product_id) || [];
        list.push(v);
        variantsByProduct.set(v.product_id, list);
      }

      const stockByProduct = new Map<number, number>();
      for (const inv of inventory || []) {
        const avail = Math.max(0, Number(inv.stock_qty || 0) - Number(inv.reserved_qty || 0));
        stockByProduct.set(inv.product_id, (stockByProduct.get(inv.product_id) || 0) + avail);
      }

      const enrichedProducts = (products || []).map((p: Record<string, unknown>) => {
        const id = Number(p.id);
        const availStock = stockByProduct.get(id) ?? 0;
        const pVariants = variantsByProduct.get(id) || [];
        return {
          ...p,
          price: Number(p.discount_price ?? p.base_price ?? 0),
          image: p.primary_image_url,
          stockQty: availStock,
          inStock: availStock > 0,
          variants: pVariants,
          packSizes: pVariants.length > 0 ? pVariants.map((v) => v.pack_label) : p.pack_sizes || ['100 g', '250 g'],
        };
      });

      const creatorBlends = enrichedProducts.filter((p) => p.source_type === 'creator');

      return jsonOk(req, {
        products: enrichedProducts,
        creatorBlends,
        banners: banners || [],
        collections: collections || [],
        creators: creators || [],
        editorial: editorial || [],
        subscriptionPlans: plans || [],
      });
    }

    // 2. GET /editorial — Published editorial lookbook stories
    if (path === '/editorial' && method === 'GET') {
      const { data: stories } = await service
        .from('editorial_stories')
        .select('*')
        .eq('status', 'published')
        .order('published_at', { ascending: false });
      return jsonOk(req, { stories: stories || [] });
    }

    // 3. GET /subscriptions/plans — Active subscription plans
    if (path === '/subscriptions/plans' && method === 'GET') {
      const { data: plans } = await service
        .from('subscription_plans')
        .select('*')
        .eq('active', true)
        .order('duration_months', { ascending: true });
      return jsonOk(req, {
        plans: plans || [],
        provider: Deno.env.get('RAZORPAY_KEY_ID') ? 'razorpay' : 'pay_per_cycle',
      });
    }

    // 4. POST /coupons/validate — Authoritative server coupon validation
    if (path === '/coupons/validate' && method === 'POST') {
      const body = await req.json();
      const code = String(body.code || '').trim().toUpperCase();
      const subtotal = Math.max(0, Number(body.subtotal || 0));
      if (!code) return jsonErr(req, 400, 'Please enter a coupon code.');

      const { data: offer } = await service
        .from('offers')
        .select('*')
        .ilike('code', code)
        .eq('active', true)
        .maybeSingle();

      if (!offer) return jsonErr(req, 404, 'Coupon code is invalid or inactive.');
      const now = Date.now();
      if (offer.starts_at && Date.parse(offer.starts_at) > now) {
        return jsonErr(req, 400, 'This coupon is not active yet.');
      }
      if (offer.ends_at && Date.parse(offer.ends_at) < now) {
        return jsonErr(req, 400, 'This coupon has expired.');
      }
      if (Number(offer.used_count) >= Number(offer.max_uses)) {
        return jsonErr(req, 400, 'This coupon has reached its redemption limit.');
      }
      if (subtotal < Number(offer.min_order_value || 0)) {
        return jsonErr(req, 400, `Minimum order value of Rs. ${offer.min_order_value} required.`);
      }

      const discount =
        offer.discount_type === 'percent'
          ? Number(((subtotal * Number(offer.discount_value)) / 100).toFixed(2))
          : Math.min(subtotal, Number(offer.discount_value));

      return jsonOk(req, {
        valid: true,
        code: offer.code,
        title: offer.title,
        discountType: offer.discount_type,
        discountValue: offer.discount_value,
        discount,
      });
    }

    // 5. POST /events & POST /analytics/track — Public telemetry (blocks client 'purchase' spoofing)
    if ((path === '/events' || path === '/analytics/track') && method === 'POST') {
      const body = await req.json();
      const eventType = String(body.eventType || '').trim().toLowerCase();

      if (path === '/analytics/track') {
        const allowed = new Set(['view', 'click', 'add_to_cart']);
        if (!allowed.has(eventType)) {
          return jsonErr(req, 403, 'Client purchase/revenue events are rejected; purchases are recorded server-side only.');
        }
        if (body.creatorId) {
          await service.from('creator_analytics_events').insert({
            creator_id: String(body.creatorId),
            product_id: body.productId ? Number(body.productId) : null,
            visitor_id: String(body.visitorId || '').slice(0, 80),
            event_type: eventType,
            revenue: 0,
            meta: body.meta && typeof body.meta === 'object' ? body.meta : {},
          });
        }
        return jsonOk(req, { ok: true });
      }

      await service.from('content_events').insert({
        event_type: String(body.eventType || 'impression').slice(0, 60),
        portal: String(body.portal || 'D2C').slice(0, 20),
        entity_type: String(body.entityType || 'banner').slice(0, 40),
        entity_id: String(body.entityId || '').slice(0, 80),
        product_id: body.productId ? Number(body.productId) : null,
        revenue: 0,
      });
      return jsonOk(req, { ok: true });
    }

    // Below routes require Authenticated Supabase JWT
    const ctx = await getAuthContext(req, service);
    if (!ctx) return jsonErr(req, 401, 'Authentication required.');

    // 6. POST /blends — Server-priced Custom Blend creation
    if (path === '/blends' && method === 'POST') {
      const body = await req.json();
      const blendName = String(body.blendName || 'Custom Spice Blend').trim().slice(0, 120);
      const packageName = String(body.packageName || 'Signature Glass Jar').trim();
      const totalGrams = Math.max(25, Math.min(5000, Math.round(Number(body.totalGrams || 100))));
      const pkgBase = PACKAGE_PRICES[packageName] ?? 199;
      const calculatedPrice = Number((pkgBase + Math.round(totalGrams * 0.6)).toFixed(2));

      const { data: blend, error } = await service
        .from('custom_blends')
        .insert({
          user_id: ctx.userId,
          blend_name: blendName,
          owner_type: ctx.roles.includes('b2b') ? 'b2b' : 'customer',
          owner_name: String(ctx.profile.name || ctx.email),
          package_name: packageName,
          total_grams: totalGrams,
          calculated_price: calculatedPrice,
          composition: Array.isArray(body.composition) ? body.composition : [],
        })
        .select('*')
        .single();

      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { blend }, 201);
    }

    // 7. Support Tickets (owner-scoped)
    if (path === '/support/tickets' && method === 'GET') {
      const { data: tickets } = await service
        .from('support_tickets')
        .select('*')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false });
      return jsonOk(req, { tickets: tickets || [] });
    }

    if (path === '/support/tickets' && method === 'POST') {
      const body = await req.json();
      const subject = String(body.subject || body.topic || 'Support Request').trim().slice(0, 200);
      const message = String(body.message || '').trim().slice(0, 4000);
      if (!message) return jsonErr(req, 400, 'Please enter a message.');
      const id = `TKT-${Date.now().toString(36).toUpperCase()}`;

      const { data: ticket, error } = await service
        .from('support_tickets')
        .insert({
          id,
          user_id: ctx.userId,
          source: String(body.source || 'D2C').toUpperCase() === 'B2B' ? 'B2B' : 'D2C',
          name: String(ctx.profile.name || ''),
          email: ctx.email,
          category: String(body.category || 'General').slice(0, 60),
          priority: String(body.priority || 'Standard (24h)').slice(0, 40),
          subject,
          reference_id: String(body.referenceId || '').slice(0, 80),
          message,
        })
        .select('*')
        .single();

      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { ticket }, 201);
    }

    // 8. Creator Messages (authenticated)
    const msgMatch = path.match(/^\/creators\/([^/]+)\/messages$/);
    if (msgMatch) {
      const creatorId = decodeURIComponent(msgMatch[1]);
      if (method === 'GET') {
        const query = service
          .from('creator_messages')
          .select('id, creator_id, sender_name, message, created_at')
          .eq('creator_id', creatorId)
          .order('created_at', { ascending: false })
          .limit(30);
        if (ctx.creatorId !== creatorId && !ctx.isStaff) {
          query.eq('sender_user_id', ctx.userId);
        }
        const { data: messages } = await query;
        return jsonOk(req, { messages: messages || [] });
      }
      if (method === 'POST') {
        const body = await req.json();
        const text = String(body.message || '').trim().slice(0, 2000);
        if (!text) return jsonErr(req, 400, 'Message cannot be empty.');
        const { data: msg, error } = await service
          .from('creator_messages')
          .insert({
            creator_id: creatorId,
            sender_user_id: ctx.userId,
            sender_name: String(ctx.profile.name || ctx.email),
            sender_email: ctx.email,
            message: text,
          })
          .select('id, creator_id, sender_name, message, created_at')
          .single();
        if (error) return jsonErr(req, 400, error.message);
        try {
          const { data: targetCreator } = await service
            .from('creators')
            .select('user_id, name')
            .eq('id', creatorId)
            .maybeSingle();
          if (targetCreator?.user_id && targetCreator.user_id !== ctx.userId) {
            await service.from('user_notifications').insert({
              user_id: targetCreator.user_id,
              title: `New Customer Message from ${msg.sender_name}`.slice(0, 160),
              description: text.slice(0, 500),
              type: 'creator',
              destination: 'Product Performance',
              is_read: false,
            });
          }
        } catch {
          // Non-blocking notification
        }
        return jsonOk(req, msg, 201);
      }
    }

    // 9. User Notifications (read + mark read ONLY)
    if (path === '/notifications' && method === 'GET') {
      const { data: notifications } = await service
        .from('user_notifications')
        .select('*')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false })
        .limit(50);
      return jsonOk(req, { notifications: notifications || [] });
    }

    if (path === '/notifications/mark-all-read' && method === 'POST') {
      await service.from('user_notifications').update({ is_read: true }).eq('user_id', ctx.userId);
      return jsonOk(req, { ok: true });
    }

    const notifReadMatch = path.match(/^\/notifications\/([^/]+)\/read$/);
    if (notifReadMatch && method === 'PATCH') {
      const notifId = decodeURIComponent(notifReadMatch[1]);
      await service
        .from('user_notifications')
        .update({ is_read: true })
        .eq('id', notifId)
        .eq('user_id', ctx.userId);
      return jsonOk(req, { ok: true });
    }

    return jsonErr(req, 404, `Unknown catalog route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
