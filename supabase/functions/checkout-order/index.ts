// Supabase Edge Function: checkout-order
// Handles atomic server-priced order creation, Razorpay Order creation & signature verification,
// owner-scoped order history/cancel/return/invoice, and pantry subscriptions.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient, hasStaffPermission, recordAuditLog } from '../_shared/authGuard.ts';
import { createRazorpayOrder, verifyRazorpayCheckoutSignature } from '../_shared/razorpay.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/checkout-order');
  return idx >= 0 ? url.pathname.slice(idx + '/checkout-order'.length) || '/' : url.pathname;
}

function triggerSheetsSyncBackground(reason: string): void {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
  const workerSecret = (Deno.env.get('SHEETS_WORKER_SECRET') || '').trim();
  if (!supabaseUrl || (!anonKey && !workerSecret)) return;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (anonKey) {
    headers['Authorization'] = `Bearer ${anonKey}`;
    headers['apikey'] = anonKey;
  }
  if (workerSecret) {
    headers['x-worker-secret'] = workerSecret;
  }

  const reqPromise = fetch(`${supabaseUrl}/functions/v1/sheets-sync-worker`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ trigger: reason }),
  }).catch(() => {});

  const edgeRuntime = (globalThis as unknown as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (edgeRuntime?.waitUntil) {
    edgeRuntime.waitUntil(reqPromise);
  }
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  try {
    const service = getServiceClient();
    const ctx = await getAuthContext(req, service);
    if (!ctx) return jsonErr(req, 401, 'Authentication required.');

    const path = subpath(req);
    const method = req.method;

    // 1. POST /create — Atomic stock reservation + server pricing + real Razorpay order
    if (path === '/create' && method === 'POST') {
      const body = await req.json();
      const idempotencyKey =
        req.headers.get('x-idempotency-key') ||
        String(body.idempotencyKey || '').trim() ||
        crypto.randomUUID();

      // Resolve any inline Blend Lab custom blend items server-side before atomic order RPC
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const preparedItems = [];
      for (const item of rawItems) {
        if (item && item.is_custom_blend && !item.custom_blend_id) {
          const totalGrams = Math.min(5000, Math.max(25, Number(item.total_grams || 100)));
          const serverBlendPrice = Number((149 + Math.max(0, (totalGrams - 50) * 0.6)).toFixed(2));
          const { data: savedBlend, error: blendErr } = await service
            .from('custom_blends')
            .insert({
              user_id: ctx.userId,
              blend_name: String(item.custom_blend_name || 'My Signature Masala').trim().slice(0, 140),
              owner_type: 'customer',
              owner_name: String(ctx.profile.name || ctx.email || 'Customer'),
              package_name: String(item.package_name || 'Signature Glass Jar').slice(0, 120),
              total_grams: totalGrams,
              calculated_price: serverBlendPrice,
              composition: Array.isArray(item.composition) ? item.composition : [],
              approval_status: 'submitted',
              production_status: 'Queued',
            })
            .select('id')
            .single();
          if (blendErr || !savedBlend?.id) {
            return jsonErr(req, 400, blendErr?.message || 'Unable to save custom blend for checkout.');
          }
          preparedItems.push({
            custom_blend_id: savedBlend.id,
            qty: Math.max(1, Number(item.qty || 1)),
          });
        } else {
          preparedItems.push(item);
        }
      }

      const requestedChannel = String(body.channel || 'D2C').toUpperCase();
      const effectiveChannel = requestedChannel === 'B2B' && ctx.isApprovedB2B ? 'B2B' : 'D2C';

      const { data: orderResult, error: rpcErr } = await service.rpc('create_order_and_reserve_stock', {
        p_user_id: ctx.userId,
        p_channel: effectiveChannel,
        p_items: preparedItems,
        p_delivery_address: body.deliveryAddress || {},
        p_delivery_option: String(body.deliveryOption || 'standard'),
        p_coupon_code: String(body.couponCode || ''),
        p_payment_method: String(body.paymentMethod || 'Razorpay'),
        p_idempotency_key: idempotencyKey,
        p_reservation_ttl_minutes: 15,
      });

      if (rpcErr || !orderResult) {
        return jsonErr(req, 400, rpcErr?.message || 'Unable to create order.');
      }

      const isCod = String(body.paymentMethod || '').toLowerCase() === 'cash on delivery';
      if (isCod) {
        triggerSheetsSyncBackground('order_created_cod');
        return jsonOk(req, { ...orderResult, provider: 'cod', requiresOnlinePayment: false }, 201);
      }

      if (orderResult.idempotent && orderResult.razorpay_order_id) {
        return jsonOk(req, {
          ...orderResult,
          razorpayOrderId: orderResult.razorpay_order_id,
          keyId: Deno.env.get('RAZORPAY_KEY_ID') || '',
          currency: 'INR',
          requiresOnlinePayment: true,
        });
      }

      const rzpKeyId = (Deno.env.get('RAZORPAY_KEY_ID') || '').trim();
      const rzpKeySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim();
      if (!rzpKeyId || !rzpKeySecret) {
        // Razorpay keys deferred: keep server-priced Pending order in public.orders & sync Customer_Orders sheet
        triggerSheetsSyncBackground('order_created_pending_gateway');
        return jsonOk(
          req,
          {
            ...orderResult,
            provider: 'pending_gateway',
            requiresOnlinePayment: false,
            paymentDeferred: true,
          },
          201
        );
      }

      let rzpOrder;
      try {
        rzpOrder = await createRazorpayOrder({
          amountPaise: Number(orderResult.amount_paise),
          currency: 'INR',
          receipt: String(orderResult.order_id),
          notes: {
            blendsy_order_id: String(orderResult.order_id),
            user_id: ctx.userId,
          },
        });
      } catch (rzpErr) {
        await service.rpc('release_expired_reservations', { p_order_id: orderResult.order_id });
        return jsonErr(req, 502, (rzpErr as Error).message || 'Payment gateway unavailable.');
      }

      await service
        .from('payments')
        .update({ razorpay_order_id: rzpOrder.id, updated_at: new Date().toISOString() })
        .eq('id', orderResult.payment_id);

      triggerSheetsSyncBackground('order_created_razorpay');
      return jsonOk(
        req,
        {
          ...orderResult,
          razorpayOrderId: rzpOrder.id,
          amountPaise: rzpOrder.amount,
          currency: rzpOrder.currency,
          keyId: Deno.env.get('RAZORPAY_KEY_ID') || '',
          requiresOnlinePayment: true,
        },
        201
      );
    }

    // 2. POST /verify-payment — Cryptographic Razorpay checkout signature verification
    if (path === '/verify-payment' && method === 'POST') {
      const body = await req.json();
      const razorpayOrderId = String(body.razorpay_order_id || '').trim();
      const razorpayPaymentId = String(body.razorpay_payment_id || '').trim();
      const razorpaySignature = String(body.razorpay_signature || '').trim();

      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return jsonErr(req, 400, 'Missing Razorpay verification fields.');
      }

      const { data: paymentRow } = await service
        .from('payments')
        .select('id, order_id, user_id')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();

      if (!paymentRow || paymentRow.user_id !== ctx.userId) {
        return jsonErr(req, 403, 'Payment record not found for your account.');
      }

      const valid = await verifyRazorpayCheckoutSignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature
      );

      if (!valid) {
        await recordAuditLog(
          service,
          { userId: ctx.userId, email: ctx.email, role: ctx.roles.join(',') },
          'payment.signature_rejected',
          'payment',
          paymentRow.order_id,
          { razorpayOrderId, razorpayPaymentId },
          req
        );
        return jsonErr(req, 400, 'Invalid payment signature. Order remains unpaid.');
      }

      const eventId = `checkout_verify:${razorpayPaymentId}`;
      const { data: confirmRes, error: confirmErr } = await service.rpc('confirm_razorpay_payment', {
        p_event_id: eventId,
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_signature: razorpaySignature,
        p_source: 'checkout_verify',
        p_payload: { verified_by_user: ctx.userId },
      });

      if (confirmErr) {
        return jsonErr(req, 400, confirmErr.message);
      }
      triggerSheetsSyncBackground('order_payment_verified');
      return jsonOk(req, confirmRes);
    }

    // 3. POST /release-payment — Releases reservation on modal dismissal
    if (path === '/release-payment' && method === 'POST') {
      const body = await req.json();
      const orderId = String(body.orderId || '').trim();
      const { data: orderRow } = await service
        .from('orders')
        .select('id, user_id, payment_status')
        .eq('id', orderId)
        .maybeSingle();

      if (!orderRow || orderRow.user_id !== ctx.userId) {
        return jsonErr(req, 404, 'Order not found.');
      }
      if (orderRow.payment_status !== 'Pending') {
        return jsonErr(req, 409, 'Only pending unpaid orders can be released.');
      }

      await service.rpc('release_expired_reservations', { p_order_id: orderId });
      return jsonOk(req, { ok: true, orderId, status: 'Cancelled' });
    }

    // 4. GET /orders — Owner-scoped order history
    if (path === '/orders' && method === 'GET') {
      const { data: orders, error } = await service
        .from('orders')
        .select('*, order_items(*), order_status_history(*)')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return jsonErr(req, 500, error.message);
      return jsonOk(req, { orders: orders || [] });
    }

    // 5. POST /orders/:id/cancel — Owner-only cancellation
    const cancelMatch = path.match(/^\/orders\/([^/]+)\/cancel$/);
    if (cancelMatch && method === 'POST') {
      const orderId = decodeURIComponent(cancelMatch[1]);
      const body = await req.json();
      const { data: orderRow } = await service.from('orders').select('*').eq('id', orderId).maybeSingle();
      if (!orderRow || orderRow.user_id !== ctx.userId) {
        return jsonErr(req, 404, 'Order not found.');
      }
      if (['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(orderRow.fulfilment_status)) {
        return jsonErr(req, 409, `Order in status '${orderRow.fulfilment_status}' cannot be cancelled.`);
      }

      await service.rpc('release_expired_reservations', { p_order_id: orderId });
      const reason = String(body.reason || 'Customer requested cancellation').slice(0, 500);
      const nextPaymentStatus = orderRow.payment_status === 'Paid' ? 'Refunded' : 'Cancelled';

      await service
        .from('orders')
        .update({
          fulfilment_status: 'Cancelled',
          payment_status: nextPaymentStatus,
          cancel_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      await service.from('order_status_history').insert({
        order_id: orderId,
        status: 'Cancelled',
        note: reason,
        actor_email: ctx.email,
      });

      if (orderRow.payment_status === 'Paid') {
        await service
          .from('payments')
          .update({
            refund_status: 'Requested',
            refund_reason: reason,
            refund_amount_paise: Math.round(Number(orderRow.total) * 100),
            updated_at: new Date().toISOString(),
          })
          .eq('order_id', orderId);
      }

      triggerSheetsSyncBackground('order_cancelled');
      return jsonOk(req, { ok: true, orderId, fulfilmentStatus: 'Cancelled', paymentStatus: nextPaymentStatus });
    }

    // 6. POST /orders/:id/return — Owner-only return request
    const returnMatch = path.match(/^\/orders\/([^/]+)\/return$/);
    if (returnMatch && method === 'POST') {
      const orderId = decodeURIComponent(returnMatch[1]);
      const body = await req.json();
      const { data: orderRow } = await service.from('orders').select('*').eq('id', orderId).maybeSingle();
      if (!orderRow || orderRow.user_id !== ctx.userId) {
        return jsonErr(req, 404, 'Order not found.');
      }
      if (orderRow.fulfilment_status !== 'Delivered') {
        return jsonErr(req, 409, 'Returns can only be requested for delivered orders.');
      }

      const reason = String(body.reason || 'Quality / damage issue').slice(0, 500);
      await service
        .from('orders')
        .update({
          fulfilment_status: 'Return Requested',
          return_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      await service.from('order_status_history').insert({
        order_id: orderId,
        status: 'Return Requested',
        note: reason,
        actor_email: ctx.email,
      });

      return jsonOk(req, { ok: true, orderId, fulfilmentStatus: 'Return Requested' });
    }

    // 7. GET /orders/:id/invoice — Owner or Admin orders:view
    const invMatch = path.match(/^\/orders\/([^/]+)\/invoice$/);
    if (invMatch && method === 'GET') {
      const orderId = decodeURIComponent(invMatch[1]);
      const { data: orderRow } = await service
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', orderId)
        .maybeSingle();

      if (!orderRow) return jsonErr(req, 404, 'Order not found.');
      if (orderRow.user_id !== ctx.userId && !hasStaffPermission(ctx, 'orders', 'view')) {
        return jsonErr(req, 403, 'Forbidden.');
      }

      return jsonOk(req, {
        invoiceNumber: `INV-${orderRow.id}`,
        issuedAt: orderRow.created_at,
        seller: { name: 'Blendsy Spices Pvt. Ltd.', gstin: '33AABCB1234F1Z5', state: 'Tamil Nadu' },
        buyer: {
          name: orderRow.customer_name,
          email: orderRow.customer_email,
          phone: orderRow.customer_phone,
          address: orderRow.delivery_address,
        },
        items: orderRow.order_items || [],
        subtotal: orderRow.subtotal,
        discount: orderRow.discount,
        gstTax: orderRow.gst_tax,
        deliveryFee: orderRow.delivery_fee,
        total: orderRow.total,
        paymentStatus: orderRow.payment_status,
      });
    }

    // 8. Subscriptions: GET /subscriptions, POST /subscriptions, PATCH /subscriptions/:id
    if (path === '/subscriptions' && method === 'GET') {
      const { data: subs } = await service
        .from('subscriptions')
        .select('*, subscription_deliveries(*)')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false });
      return jsonOk(req, { subscriptions: subs || [] });
    }

    if (path === '/subscriptions' && method === 'POST') {
      const body = await req.json();
      if (!body.consentGiven) return jsonErr(req, 400, 'Explicit recurring subscription consent is required.');
      const qty = Math.max(1, Math.min(20, Number(body.quantity || 1)));

      const [{ data: prod }, { data: plan }] = await Promise.all([
        service
          .from('products')
          .select('id, name, primary_image_url, base_price, discount_price, published, archived')
          .eq('id', Number(body.productId))
          .maybeSingle(),
        service.from('subscription_plans').select('*').eq('id', Number(body.planId)).eq('active', true).maybeSingle(),
      ]);

      if (!prod || !prod.published || prod.archived) return jsonErr(req, 404, 'Product unavailable for subscription.');
      if (!plan) return jsonErr(req, 404, 'Subscription plan unavailable.');

      const unitPrice = Number(prod.discount_price ?? prod.base_price);
      const cycleTotal = Number((unitPrice * qty * (1 - Number(plan.discount_percent) / 100)).toFixed(2));
      const today = new Date();
      const nextDate = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);

      const { data: created, error: subErr } = await service
        .from('subscriptions')
        .insert({
          user_id: ctx.userId,
          product_id: prod.id,
          product_name: prod.name,
          product_image: prod.primary_image_url,
          plan_id: plan.id,
          plan_name: plan.name,
          duration_months: plan.duration_months,
          frequency: String(body.frequency || plan.default_frequency),
          quantity: qty,
          unit_price: unitPrice,
          discount_percent: plan.discount_percent,
          cycle_total: cycleTotal,
          delivery_address: body.deliveryAddress || {},
          status: 'Active',
          consent_given: true,
          consent_timestamp: today.toISOString(),
          payment_provider: Deno.env.get('RAZORPAY_KEY_ID') ? 'razorpay' : 'pay_per_cycle',
          next_billing_date: nextDate,
          next_delivery_date: nextDate,
        })
        .select('*')
        .single();

      if (subErr) return jsonErr(req, 400, subErr.message);

      await service.from('subscription_deliveries').insert({
        subscription_id: created.id,
        scheduled_date: nextDate,
        status: 'Scheduled',
        amount: cycleTotal,
        note: 'Initial scheduled cycle',
      });

      return jsonOk(req, { subscription: created }, 201);
    }

    const subPatchMatch = path.match(/^\/subscriptions\/([^/]+)$/);
    if (subPatchMatch && method === 'PATCH') {
      const subId = decodeURIComponent(subPatchMatch[1]);
      const body = await req.json();
      const { data: existing } = await service.from('subscriptions').select('*').eq('id', subId).maybeSingle();
      if (!existing || existing.user_id !== ctx.userId) return jsonErr(req, 404, 'Subscription not found.');

      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.action === 'pause') updates.status = 'Paused';
      if (body.action === 'resume') updates.status = 'Active';
      if (body.action === 'cancel') updates.status = 'Cancelled';
      if (body.action === 'skip') updates.skip_next = true;
      if (typeof body.reminderEnabled === 'boolean') updates.reminder_enabled = body.reminderEnabled;
      if (body.frequency) updates.frequency = String(body.frequency);
      if (body.quantity) {
        const q = Math.max(1, Math.min(20, Number(body.quantity)));
        updates.quantity = q;
        updates.cycle_total = Number((Number(existing.unit_price) * q * (1 - Number(existing.discount_percent) / 100)).toFixed(2));
      }
      if (body.deliveryAddress) updates.delivery_address = body.deliveryAddress;

      const { data: updated, error } = await service
        .from('subscriptions')
        .update(updates)
        .eq('id', subId)
        .select('*')
        .single();

      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { subscription: updated });
    }

    return jsonErr(req, 404, `Unknown checkout-order route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
