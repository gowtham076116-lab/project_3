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

function isGibberishText(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (/(.)\1{3,}/i.test(s)) return true;
  const alphaTokens = s.split(/[^a-zA-Z]+/).filter(Boolean);
  if (alphaTokens.length === 0) return true;
  for (const tok of alphaTokens) {
    if (tok.length >= 6 && /[bcdfghjklmnpqrstvwxyz]{6,}/i.test(tok)) return true;
    if (tok.length >= 6 && !/[aeiou]/i.test(tok)) return true;
    if (tok.length >= 12) {
      const vowels = (tok.match(/[aeiou]/gi) || []).length;
      if (vowels / tok.length < 0.18) return true;
    }
  }
  return false;
}

function validateAndFormatDeliveryAddress(raw: Record<string, unknown> | undefined) {
  const addr = raw && typeof raw === 'object' ? raw : {};
  const name = String(addr.name || '').trim();
  const email = String(addr.email || '').trim();
  const phone = String(addr.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const street = String(addr.line1 || addr.address || '').trim();
  const city = String(addr.city || '').trim();
  const state = String(addr.state || '').trim();
  const pincode = String(addr.pincode || addr.pin || '').replace(/\D/g, '');

  if (!/[a-zA-Z]{2,}/.test(name) || isGibberishText(name)) {
    return { error: 'Enter a valid full name (at least 2 real letters).' };
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    return { error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' };
  }
  const streetWords = street.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  if (street.length < 8 || streetWords.length < 2 || !/[aeiou]/i.test(street) || isGibberishText(street)) {
    return { error: 'Enter a complete street / house / area address (at least 8 characters and 2 real words).' };
  }
  if (!/[a-zA-Z]{2,}/.test(city) || isGibberishText(city)) {
    return { error: 'Enter a valid city name.' };
  }
  if (state && (!/[a-zA-Z]{2,}/.test(state) || isGibberishText(state))) {
    return { error: 'Enter a valid state name.' };
  }
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    return { error: 'Enter a valid 6-digit Indian PIN code.' };
  }

  const formattedAddress = [name, street, city, state, pincode]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');

  return {
    cleaned: {
      ...addr,
      name,
      email,
      phone,
      line1: street,
      address: street,
      city,
      state,
      pincode,
      pin: pincode,
      formatted_address: formattedAddress,
    },
  };
}

async function notifyCustomer(
  service: ReturnType<typeof getServiceClient>,
  userId: string,
  title: string,
  description: string,
  type = 'order',
  destination = 'My Orders'
) {
  if (!userId) return;
  try {
    await service.from('user_notifications').insert({
      user_id: userId,
      title: title.slice(0, 160),
      description: description.slice(0, 500),
      type,
      destination,
      is_read: false,
    });
  } catch {
    // Non-blocking notification insert
  }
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

      const addrCheck = validateAndFormatDeliveryAddress(body.deliveryAddress as Record<string, unknown>);
      if ('error' in addrCheck) {
        return jsonErr(req, 400, addrCheck.error || 'Please provide a valid delivery address.');
      }

      const requestedChannel = String(body.channel || 'D2C').toUpperCase();
      const effectiveChannel = requestedChannel === 'B2B' && ctx.isApprovedB2B ? 'B2B' : 'D2C';

      const { data: orderResult, error: rpcErr } = await service.rpc('create_order_and_reserve_stock', {
        p_user_id: ctx.userId,
        p_channel: effectiveChannel,
        p_items: preparedItems,
        p_delivery_address: addrCheck.cleaned,
        p_delivery_option: String(body.deliveryOption || 'standard'),
        p_coupon_code: String(body.couponCode || ''),
        p_payment_method: String(body.paymentMethod || 'Razorpay'),
        p_idempotency_key: idempotencyKey,
        p_reservation_ttl_minutes: 15,
      });

      if (rpcErr || !orderResult) {
        return jsonErr(req, 400, rpcErr?.message || 'Unable to create order.');
      }

      const orderTotalLabel = `₹${Number(orderResult.total || 0).toLocaleString('en-IN')}`;
      const isCod = String(body.paymentMethod || '').toLowerCase() === 'cash on delivery';
      if (isCod) {
        await notifyCustomer(
          service,
          ctx.userId,
          `Order #${orderResult.order_id} Confirmed`,
          `Your fresh spice blend order of ${orderTotalLabel} has been placed (Cash on Delivery).`
        );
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
        // Client Showcase / Demo Gateway mode when live Razorpay keys are not yet configured
        const demoRzpOrderId = `order_demo_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
        await Promise.all([
          service
            .from('payments')
            .update({ razorpay_order_id: demoRzpOrderId, updated_at: new Date().toISOString() })
            .eq('id', orderResult.payment_id),
          service
            .from('orders')
            .update({ payment_status: 'pending_razorpay', updated_at: new Date().toISOString() })
            .eq('id', orderResult.order_id),
        ]);
        triggerSheetsSyncBackground('order_created_demo_gateway');
        return jsonOk(
          req,
          {
            ...orderResult,
            payment_status: 'pending_razorpay',
            provider: 'razorpay_demo',
            razorpayOrderId: demoRzpOrderId,
            amountPaise: Number(orderResult.amount_paise),
            currency: 'INR',
            keyId: '',
            requiresOnlinePayment: true,
            demoGateway: true,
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

      await notifyCustomer(
        service,
        ctx.userId,
        `Order #${orderResult.order_id} Created`,
        `Your fresh spice blend order of ${orderTotalLabel} is ready for Razorpay payment completion.`
      );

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

    // 2. POST /verify-payment — Cryptographic Razorpay checkout signature verification (or Demo Gateway when secret unset)
    if (path === '/verify-payment' && method === 'POST') {
      const body = await req.json();
      const razorpayOrderId = String(body.razorpay_order_id || '').trim();
      const razorpayPaymentId = String(body.razorpay_payment_id || '').trim();
      const razorpaySignature = String(body.razorpay_signature || '').trim();
      const paymentMethodLabel = String(body.payment_method || body.paymentMethod || '').trim().slice(0, 120);

      const rzpKeySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim();
      const isDemoVerification =
        !rzpKeySecret &&
        razorpayPaymentId.startsWith('pay_demo_') &&
        razorpayOrderId.startsWith('order_demo_');

      if (!razorpayOrderId || !razorpayPaymentId || (!isDemoVerification && !razorpaySignature)) {
        return jsonErr(req, 400, 'Missing Razorpay verification fields.');
      }

      const { data: paymentRow } = await service
        .from('payments')
        .select('id, order_id, user_id, amount_paise')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();

      if (!paymentRow || paymentRow.user_id !== ctx.userId) {
        return jsonErr(req, 403, 'Payment record not found for your account.');
      }

      if (!isDemoVerification) {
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
      }

      const eventId = `${isDemoVerification ? 'demo_checkout_verify' : 'checkout_verify'}:${razorpayPaymentId}`;
      const { data: confirmRes, error: confirmErr } = await service.rpc('confirm_razorpay_payment', {
        p_event_id: eventId,
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_signature: isDemoVerification ? 'demo_gateway_verified' : razorpaySignature,
        p_source: isDemoVerification ? 'demo_checkout_verify' : 'checkout_verify',
        p_payload: { verified_by_user: ctx.userId, demo_gateway: isDemoVerification, method: body.method || '' },
      });

      if (confirmErr) {
        return jsonErr(req, 400, confirmErr.message);
      }

      if (paymentMethodLabel) {
        await service
          .from('orders')
          .update({ payment_method: paymentMethodLabel, updated_at: new Date().toISOString() })
          .eq('id', paymentRow.order_id);
      }

      const amountLabel = `₹${(Number(paymentRow.amount_paise || 0) / 100).toLocaleString('en-IN')}`;
      await notifyCustomer(
        service,
        ctx.userId,
        `Order & Payment Confirmed — #${paymentRow.order_id}`,
        `Your Razorpay payment of ${amountLabel} (${razorpayPaymentId}) has been verified. Your Blendsy order is now confirmed!`
      );
      triggerSheetsSyncBackground('order_payment_verified');
      return jsonOk(req, {
        ...confirmRes,
        order_id: paymentRow.order_id,
        razorpay_payment_id: razorpayPaymentId,
        payment_status: 'Paid',
        status: 'confirmed',
        demoGateway: isDemoVerification,
      });
    }

    // 3. POST /release-payment — Releases reservation on modal dismissal or simulated payment failure
    if (path === '/release-payment' && method === 'POST') {
      const body = await req.json();
      const orderId = String(body.orderId || '').trim();
      const isFailed = Boolean(body.failed);
      const { data: orderRow } = await service
        .from('orders')
        .select('id, user_id, payment_status')
        .eq('id', orderId)
        .maybeSingle();

      if (!orderRow || orderRow.user_id !== ctx.userId) {
        return jsonErr(req, 404, 'Order not found.');
      }
      if (!['Pending', 'pending_razorpay'].includes(String(orderRow.payment_status || ''))) {
        return jsonErr(req, 409, 'Only pending unpaid orders can be released.');
      }

      await service.rpc('release_expired_reservations', { p_order_id: orderId });
      const finalPayStatus = isFailed ? 'Failed' : 'Cancelled';
      await Promise.all([
        service
          .from('orders')
          .update({
            payment_status: finalPayStatus,
            fulfilment_status: 'Cancelled',
            cancel_reason: String(body.reason || (isFailed ? 'Payment failed at gateway' : 'Payment cancelled by customer')).slice(0, 500),
            updated_at: new Date().toISOString(),
          })
          .eq('id', orderId),
        service
          .from('payments')
          .update({
            status: isFailed ? 'failed' : 'failed',
            updated_at: new Date().toISOString(),
          })
          .eq('order_id', orderId),
      ]);
      triggerSheetsSyncBackground(isFailed ? 'order_payment_failed' : 'order_payment_cancelled');
      return jsonOk(req, { ok: true, orderId, payment_status: finalPayStatus, status: 'Cancelled' });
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

      await notifyCustomer(
        service,
        ctx.userId,
        `Order #${orderId} Cancelled`,
        `Your order #${orderId} has been cancelled (${nextPaymentStatus}). Reason: ${reason}.`,
        'order',
        'My Orders'
      );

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

      await notifyCustomer(
        service,
        ctx.userId,
        `Return Requested — Order #${orderId}`,
        `We received your return request for order #${orderId} (${reason}). Our team will review shortly.`,
        'order',
        'My Orders'
      );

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
      const addrCheck = validateAndFormatDeliveryAddress(body.deliveryAddress as Record<string, unknown>);
      if ('error' in addrCheck) {
        return jsonErr(req, 400, addrCheck.error || 'Please provide a valid delivery address.');
      }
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
      const gross = Number((unitPrice * qty).toFixed(2));
      const discountAmt = Number(((gross * Number(plan.discount_percent)) / 100).toFixed(2));
      const subtotal = Number((gross - discountAmt).toFixed(2));
      const gstTax = Number((subtotal * 0.05).toFixed(2));
      const cycleTotal = Number((subtotal + gstTax).toFixed(2));
      const amountPaise = Math.round(cycleTotal * 100);
      const today = new Date();
      const nextDate = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);
      const freq = String(body.frequency || plan.default_frequency);

      const rzpKeyId = (Deno.env.get('RAZORPAY_KEY_ID') || '').trim();
      const rzpKeySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim();
      const hasLiveRazorpay = Boolean(rzpKeyId && rzpKeySecret);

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
          frequency: freq,
          quantity: qty,
          unit_price: unitPrice,
          discount_percent: plan.discount_percent,
          cycle_total: cycleTotal,
          delivery_address: addrCheck.cleaned,
          status: 'Active',
          consent_given: true,
          consent_timestamp: today.toISOString(),
          payment_provider: hasLiveRazorpay ? 'razorpay' : 'pay_per_cycle',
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
        note: hasLiveRazorpay ? 'Awaiting Razorpay payment confirmation' : 'Scheduled via Razorpay (pending gateway keys)',
      });

      const billNumber = `SUB-${String(created.id).slice(0, 8).toUpperCase()}`;
      const billSummary = {
        billNumber,
        subscriptionId: created.id,
        productName: prod.name,
        planName: plan.name,
        frequency: freq,
        quantity: qty,
        unitPrice,
        gross,
        discountPercent: Number(plan.discount_percent || 0),
        discountAmount: discountAmt,
        subtotal,
        gstTax,
        shippingFee: 0,
        grandTotal: cycleTotal,
        paymentMethod: 'Razorpay',
        paymentStatus: hasLiveRazorpay ? 'Pending' : 'pending_razorpay',
        nextBillingDate: nextDate,
        nextDeliveryDate: nextDate,
        deliveryAddress: addrCheck.cleaned.formatted_address,
        phone: addrCheck.cleaned.phone,
        issuedAt: today.toISOString(),
      };

      if (hasLiveRazorpay) {
        let rzpOrder;
        try {
          rzpOrder = await createRazorpayOrder({
            amountPaise,
            currency: 'INR',
            receipt: String(created.id).slice(0, 40),
            notes: {
              subscription_id: String(created.id),
              bill_number: billNumber,
              user_id: ctx.userId,
            },
          });
        } catch (rzpErr) {
          return jsonErr(req, 502, (rzpErr as Error).message || 'Razorpay gateway unavailable.');
        }

        return jsonOk(
          req,
          {
            subscription: created,
            billSummary,
            razorpayOrderId: rzpOrder.id,
            amountPaise: rzpOrder.amount,
            currency: rzpOrder.currency,
            keyId: rzpKeyId,
            requiresOnlinePayment: true,
          },
          201
        );
      }

      // Razorpay keys deferred: generate full subscription bill & push into Customer Notification Bell
      await notifyCustomer(
        service,
        ctx.userId,
        `Subscription Bill #${billNumber} — ${prod.name}`,
        `${plan.name} (${freq}) · ${qty} × ₹${unitPrice.toFixed(2)} = ₹${gross.toFixed(2)} − Discount ₹${discountAmt.toFixed(2)} + GST ₹${gstTax.toFixed(2)} + Free Shipping = Total ₹${cycleTotal.toFixed(2)} (Razorpay pending_razorpay). Next delivery: ${nextDate}.`,
        'order',
        'My Pantry'
      );

      return jsonOk(
        req,
        {
          subscription: created,
          billSummary,
          requiresOnlinePayment: false,
          paymentDeferred: true,
        },
        201
      );
    }

    const subVerifyMatch = path.match(/^\/subscriptions\/([^/]+)\/verify-payment$/);
    if (subVerifyMatch && method === 'POST') {
      const subId = decodeURIComponent(subVerifyMatch[1]);
      const body = await req.json();
      const razorpayOrderId = String(body.razorpay_order_id || '').trim();
      const razorpayPaymentId = String(body.razorpay_payment_id || '').trim();
      const razorpaySignature = String(body.razorpay_signature || '').trim();

      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return jsonErr(req, 400, 'Missing Razorpay payment verification fields.');
      }

      const { data: existing } = await service.from('subscriptions').select('*').eq('id', subId).maybeSingle();
      if (!existing || existing.user_id !== ctx.userId) {
        return jsonErr(req, 404, 'Subscription not found.');
      }

      const valid = await verifyRazorpayCheckoutSignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature
      );
      if (!valid) {
        return jsonErr(req, 400, 'Invalid Razorpay signature for subscription payment.');
      }

      await service
        .from('subscriptions')
        .update({ status: 'Active', payment_provider: 'razorpay', updated_at: new Date().toISOString() })
        .eq('id', subId);

      await service
        .from('subscription_deliveries')
        .update({ status: 'Paid', note: `Paid via Razorpay (${razorpayPaymentId})` })
        .eq('subscription_id', subId)
        .eq('status', 'Scheduled');

      const gross = Number((Number(existing.unit_price) * Number(existing.quantity)).toFixed(2));
      const discountAmt = Number(((gross * Number(existing.discount_percent || 0)) / 100).toFixed(2));
      const subtotal = Number((gross - discountAmt).toFixed(2));
      const gstTax = Number((subtotal * 0.05).toFixed(2));
      const cycleTotal = Number(existing.cycle_total || (subtotal + gstTax).toFixed(2));
      const billNumber = `SUB-${String(existing.id).slice(0, 8).toUpperCase()}`;
      const addrObj = (existing.delivery_address || {}) as Record<string, unknown>;

      const billSummary = {
        billNumber,
        subscriptionId: existing.id,
        razorpayPaymentId,
        productName: existing.product_name,
        planName: existing.plan_name,
        frequency: existing.frequency,
        quantity: Number(existing.quantity || 1),
        unitPrice: Number(existing.unit_price || 0),
        gross,
        discountPercent: Number(existing.discount_percent || 0),
        discountAmount: discountAmt,
        subtotal,
        gstTax,
        shippingFee: 0,
        grandTotal: cycleTotal,
        paymentMethod: 'Razorpay',
        paymentStatus: 'Paid',
        nextBillingDate: existing.next_billing_date,
        nextDeliveryDate: existing.next_delivery_date,
        deliveryAddress: String(addrObj.formatted_address || ''),
        phone: String(addrObj.phone || ''),
        issuedAt: new Date().toISOString(),
      };

      await notifyCustomer(
        service,
        ctx.userId,
        `Subscription Bill #${billNumber} Paid — ${existing.product_name}`,
        `Paid ₹${cycleTotal.toFixed(2)} via Razorpay (${razorpayPaymentId}) · ${existing.plan_name} (${existing.frequency}) · Base ₹${gross.toFixed(2)} − Discount ₹${discountAmt.toFixed(2)} + GST ₹${gstTax.toFixed(2)} + Free Shipping. Next delivery: ${existing.next_delivery_date}.`,
        'order',
        'My Pantry'
      );

      return jsonOk(req, { verified: true, subscription: existing, billSummary });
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

      if (body.action) {
        const act = String(body.action).toLowerCase();
        const actLabel =
          act === 'pause'
            ? 'Paused'
            : act === 'resume'
              ? 'Resumed'
              : act === 'cancel'
                ? 'Cancelled'
                : act === 'skip'
                  ? 'Next Delivery Skipped'
                  : 'Updated';
        await notifyCustomer(
          service,
          ctx.userId,
          `Subscription ${actLabel} — ${existing.product_name}`,
          `Your ${existing.plan_name} (${existing.frequency}) subscription status is now ${updated.status}.`,
          'order',
          'My Pantry'
        );
      }

      return jsonOk(req, { subscription: updated });
    }

    return jsonErr(req, 404, `Unknown checkout-order route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
