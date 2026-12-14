-- =============================================================================
-- Migration 202612140002: Allow authenticated users to persist their own notifications
-- + backfill confirmation notifications for existing orders
-- =============================================================================

GRANT INSERT ON TABLE public.user_notifications TO authenticated;

DROP POLICY IF EXISTS user_notifications_insert_own ON public.user_notifications;
CREATE POLICY user_notifications_insert_own ON public.user_notifications
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Backfill order confirmation notifications for existing orders that do not have one yet
INSERT INTO public.user_notifications (user_id, title, description, type, destination, is_read, created_at)
SELECT
  o.user_id,
  'Order #' || o.id || ' — ' || COALESCE(NULLIF(o.fulfilment_status, ''), 'Order Placed'),
  'Your Blendsy order of ₹' || round(COALESCE(o.total, 0), 2)::text || ' (' || COALESCE(o.payment_method, 'Razorpay') || ' · ' || COALESCE(o.payment_status, 'Pending') || ') is recorded.',
  'order',
  'My Orders',
  FALSE,
  o.created_at
FROM public.orders o
WHERE o.user_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.user_notifications n
    WHERE n.user_id = o.user_id AND n.title LIKE '%' || o.id || '%'
  );
