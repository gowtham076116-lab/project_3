-- =============================================================================
-- Migration 202612140001: Support pending_razorpay payment_status + Realtime Notifications
-- =============================================================================

-- 1. Expand public.orders.payment_status CHECK constraint to allow pending_razorpay
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('Pending', 'pending_razorpay', 'Paid', 'Failed', 'Refunded', 'COD_Pending', 'Cancelled'));

-- 2. Enable Supabase Realtime publication for user_notifications (safe idempotent block)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'user_notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
    END IF;
  END IF;
END $$;
