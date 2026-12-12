// Supabase Edge Function: razorpay-webhook
// Verifies raw-body X-Razorpay-Signature (HMAC-SHA256) and processes payment/refund events idempotently.
import { jsonErr, jsonOk } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/authGuard.ts';
import { verifyRazorpayWebhookSignature } from '../_shared/razorpay.ts';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonErr(req, 405, 'Method not allowed. Razorpay webhooks require POST.');
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature') || '';
    const eventIdHeader = req.headers.get('x-razorpay-event-id') || '';

    const isValid = await verifyRazorpayWebhookSignature(rawBody, signature);
    const service = getServiceClient();

    if (!isValid) {
      await service.from('webhook_events').insert({
        provider: 'razorpay',
        event_id: eventIdHeader || `invalid:${crypto.randomUUID()}`,
        event_type: 'signature_rejected',
        signature_valid: false,
        payload: { truncated: rawBody.slice(0, 500) },
        error: 'invalid_x_razorpay_signature',
      });
      return jsonErr(req, 401, 'Invalid Razorpay webhook signature.');
    }

    const payload = JSON.parse(rawBody);
    const eventType = String(payload.event || '');
    const paymentEntity = payload?.payload?.payment?.entity || {};
    const orderEntity = payload?.payload?.order?.entity || {};
    const refundEntity = payload?.payload?.refund?.entity || {};

    const razorpayOrderId = String(paymentEntity.order_id || orderEntity.id || '');
    const razorpayPaymentId = String(paymentEntity.id || refundEntity.payment_id || '');
    const eventId =
      eventIdHeader ||
      `${eventType}:${razorpayOrderId || razorpayPaymentId || payload.created_at || crypto.randomUUID()}`;

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      if (!razorpayOrderId || !razorpayPaymentId) {
        return jsonErr(req, 400, 'Missing order_id or payment_id in Razorpay event.');
      }

      const { data: res, error } = await service.rpc('confirm_razorpay_payment', {
        p_event_id: eventId,
        p_razorpay_order_id: razorpayOrderId,
        p_razorpay_payment_id: razorpayPaymentId,
        p_signature: signature,
        p_source: `webhook:${eventType}`,
        p_payload: payload,
      });

      if (error) return jsonErr(req, 500, error.message);
      return jsonOk(req, { ok: true, eventType, result: res });
    }

    if (eventType === 'payment.failed') {
      const { data: existingEvent } = await service
        .from('webhook_events')
        .select('id')
        .eq('event_id', eventId)
        .maybeSingle();
      if (existingEvent) return jsonOk(req, { ok: true, idempotent_replay: true });

      await service.from('webhook_events').insert({
        provider: 'razorpay',
        event_id: eventId,
        event_type: eventType,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        signature_valid: true,
        payload,
      });

      const { data: payRow } = await service
        .from('payments')
        .select('id, order_id')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();

      if (payRow) {
        await service.rpc('release_expired_reservations', { p_order_id: payRow.order_id });
        await service
          .from('payments')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .eq('id', payRow.id);
        await service
          .from('orders')
          .update({ payment_status: 'Failed', updated_at: new Date().toISOString() })
          .eq('id', payRow.order_id);
      }

      await service
        .from('webhook_events')
        .update({ processed_at: new Date().toISOString() })
        .eq('event_id', eventId);

      return jsonOk(req, { ok: true, eventType, released: Boolean(payRow) });
    }

    if (eventType === 'refund.processed') {
      const { data: existingEvent } = await service
        .from('webhook_events')
        .select('id')
        .eq('event_id', eventId)
        .maybeSingle();
      if (existingEvent) return jsonOk(req, { ok: true, idempotent_replay: true });

      await service.from('webhook_events').insert({
        provider: 'razorpay',
        event_id: eventId,
        event_type: eventType,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        signature_valid: true,
        payload,
      });

      if (razorpayPaymentId) {
        const { data: payRow } = await service
          .from('payments')
          .select('id, order_id')
          .eq('razorpay_payment_id', razorpayPaymentId)
          .maybeSingle();

        if (payRow) {
          await service
            .from('payments')
            .update({
              status: 'refunded',
              refund_id: String(refundEntity.id || ''),
              refund_status: 'Processed',
              refund_amount_paise: Number(refundEntity.amount || 0),
              updated_at: new Date().toISOString(),
            })
            .eq('id', payRow.id);

          await service
            .from('orders')
            .update({ payment_status: 'Refunded', updated_at: new Date().toISOString() })
            .eq('id', payRow.order_id);
        }
      }

      await service
        .from('webhook_events')
        .update({ processed_at: new Date().toISOString() })
        .eq('event_id', eventId);

      return jsonOk(req, { ok: true, eventType });
    }

    await service.from('webhook_events').upsert(
      {
        provider: 'razorpay',
        event_id: eventId,
        event_type: eventType || 'unknown',
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        signature_valid: true,
        payload,
        processed_at: new Date().toISOString(),
      },
      { onConflict: 'event_id' }
    );

    return jsonOk(req, { ok: true, ignoredEvent: eventType });
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Webhook processing error.');
  }
});
