-- =============================================================================
-- Migration 202612090006: Fix PL/pgSQL unassigned RECORD reference in
-- create_order_and_reserve_stock (v_b2b.id / v_variant.id for D2C orders)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_order_and_reserve_stock(
  p_user_id UUID,
  p_channel TEXT,
  p_items JSONB,
  p_delivery_address JSONB,
  p_delivery_option TEXT DEFAULT 'standard',
  p_coupon_code TEXT DEFAULT '',
  p_payment_method TEXT DEFAULT 'Razorpay',
  p_idempotency_key TEXT DEFAULT NULL,
  p_reservation_ttl_minutes INT DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_existing_order RECORD;
  v_profile RECORD;
  v_b2b RECORD;
  v_b2b_id UUID := NULL;
  v_is_b2b_verified BOOLEAN := FALSE;
  v_order_id TEXT;
  v_payment_id UUID;
  v_item JSONB;
  v_prod RECORD;
  v_variant RECORD;
  v_variant_id BIGINT := NULL;
  v_variant_price NUMERIC(12,2) := NULL;
  v_variant_pack_label TEXT := NULL;
  v_inv RECORD;
  v_blend RECORD;
  v_rfq RECORD;
  v_qty INT;
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := 0;
  v_delivery_fee NUMERIC(12,2) := 0;
  v_gst_tax NUMERIC(12,2) := 0;
  v_total NUMERIC(12,2) := 0;
  v_offer RECORD;
  v_applied_coupon TEXT := '';
  v_total_qty INT := 0;
  v_expires_at TIMESTAMPTZ := now() + make_interval(mins => GREATEST(5, LEAST(p_reservation_ttl_minutes, 60)));
  v_resolved_items JSONB := '[]'::jsonb;
  v_pack_label TEXT;
  v_weight_mult NUMERIC(10,4);
BEGIN
  -- 1. Idempotency check
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT o.id, o.total, o.subtotal, o.discount, o.gst_tax, o.delivery_fee, o.payment_status, p.id AS payment_id, p.razorpay_order_id
    INTO v_existing_order
    FROM public.orders o
    LEFT JOIN public.payments p ON p.order_id = o.id
    WHERE o.idempotency_key = p_idempotency_key
      AND o.user_id = p_user_id
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'idempotent', TRUE,
        'order_id', v_existing_order.id,
        'payment_id', v_existing_order.payment_id,
        'razorpay_order_id', v_existing_order.razorpay_order_id,
        'subtotal', v_existing_order.subtotal,
        'discount', v_existing_order.discount,
        'gst_tax', v_existing_order.gst_tax,
        'delivery_fee', v_existing_order.delivery_fee,
        'total', v_existing_order.total,
        'amount_paise', ROUND(v_existing_order.total * 100)::BIGINT,
        'payment_status', v_existing_order.payment_status
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must include at least one item.' USING ERRCODE = '22023';
  END IF;

  -- 2. Verify caller profile & B2B KYC eligibility
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.status <> 'active' THEN
    RAISE EXCEPTION 'Active user profile required to place orders.' USING ERRCODE = '42501';
  END IF;

  IF upper(COALESCE(p_channel, 'D2C')) = 'B2B' THEN
    SELECT b.* INTO v_b2b
    FROM public.b2b_businesses b
    JOIN public.user_roles ur ON ur.user_id = b.owner_user_id AND ur.role = 'b2b'
    WHERE b.owner_user_id = p_user_id
      AND b.kyc_status = 'approved'
      AND b.account_status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Approved B2B KYC account is required for wholesale orders.' USING ERRCODE = '42501';
    END IF;
    v_is_b2b_verified := TRUE;
    v_b2b_id := v_b2b.id;
  END IF;

  v_order_id := 'BL-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 10));

  -- 3. Resolve every line item from authoritative server rows & lock inventory FOR UPDATE
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item ->> 'qty')::INT, 0);
    IF v_qty <= 0 OR v_qty > 10000 THEN
      RAISE EXCEPTION 'Invalid item quantity: %', v_qty USING ERRCODE = '22023';
    END IF;
    v_total_qty := v_total_qty + v_qty;

    -- Case A: Verified Custom Blend owned by caller
    IF NULLIF(v_item ->> 'custom_blend_id', '') IS NOT NULL THEN
      SELECT * INTO v_blend
      FROM public.custom_blends
      WHERE id = (v_item ->> 'custom_blend_id')::UUID
        AND user_id = p_user_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Custom blend not found or not owned by user.' USING ERRCODE = '42501';
      END IF;

      v_unit_price := v_blend.calculated_price;
      v_line_total := ROUND(v_unit_price * v_qty, 2);
      v_subtotal := v_subtotal + v_line_total;

      v_resolved_items := v_resolved_items || jsonb_build_array(jsonb_build_object(
        'product_id', NULL,
        'variant_id', NULL,
        'inventory_id', NULL,
        'custom_blend_id', v_blend.id,
        'name', v_blend.blend_name,
        'unit', v_blend.total_grams || ' g',
        'qty', v_qty,
        'unit_price', v_unit_price,
        'line_total', v_line_total,
        'custom_blend_snapshot', v_blend.composition
      ));
      CONTINUE;
    END IF;

    -- Case B: Admin-Quoted B2B RFQ owned by caller
    IF NULLIF(v_item ->> 'b2b_quote_id', '') IS NOT NULL THEN
      IF NOT v_is_b2b_verified THEN
        RAISE EXCEPTION 'Approved B2B account required to convert RFQ quotes.' USING ERRCODE = '42501';
      END IF;
      SELECT * INTO v_rfq
      FROM public.b2b_requests
      WHERE id = v_item ->> 'b2b_quote_id'
        AND business_id = v_b2b_id
        AND status = 'Quoted'
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'RFQ quote is not in admin-quoted status or not owned by your business.' USING ERRCODE = '42501';
      END IF;
      IF v_rfq.valid_until IS NOT NULL AND v_rfq.valid_until < CURRENT_DATE THEN
        RAISE EXCEPTION 'RFQ quote has expired.' USING ERRCODE = '22023';
      END IF;
      IF v_rfq.quoted_amount IS NULL OR v_rfq.quoted_amount <= 0 THEN
        RAISE EXCEPTION 'RFQ quote does not have an approved server amount.' USING ERRCODE = '22023';
      END IF;

      v_unit_price := v_rfq.quoted_amount;
      v_qty := 1;
      v_line_total := v_rfq.quoted_amount;
      v_subtotal := v_subtotal + v_line_total;

      UPDATE public.b2b_requests SET status = 'Converted', pipeline_stage = 'Order placed', updated_at = now()
      WHERE id = v_rfq.id;

      v_resolved_items := v_resolved_items || jsonb_build_array(jsonb_build_object(
        'product_id', NULL,
        'variant_id', NULL,
        'inventory_id', NULL,
        'custom_blend_id', NULL,
        'name', v_rfq.title,
        'unit', 'Quoted Lot',
        'qty', 1,
        'unit_price', v_unit_price,
        'line_total', v_line_total,
        'custom_blend_snapshot', NULL
      ));
      CONTINUE;
    END IF;

    -- Case C: Standard Catalog Product / Variant
    SELECT * INTO v_prod
    FROM public.products
    WHERE id = (v_item ->> 'product_id')::BIGINT
      AND published = TRUE
      AND archived = FALSE
      AND purchasable = TRUE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % is unavailable.', v_item ->> 'product_id' USING ERRCODE = '22023';
    END IF;

    v_pack_label := COALESCE(NULLIF(trim(v_item ->> 'pack_label'), ''), v_prod.unit);
    v_variant_id := NULL;
    v_variant_price := NULL;
    v_variant_pack_label := NULL;

    IF NULLIF(v_item ->> 'variant_id', '') IS NOT NULL THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = (v_item ->> 'variant_id')::BIGINT
        AND product_id = v_prod.id
        AND active = TRUE;
      IF FOUND THEN
        v_variant_id := v_variant.id;
        v_variant_price := COALESCE(v_variant.discount_price, v_variant.price);
        v_variant_pack_label := v_variant.pack_label;
      END IF;
    ELSE
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE product_id = v_prod.id
        AND lower(pack_label) = lower(v_pack_label)
        AND active = TRUE
      LIMIT 1;
      IF FOUND THEN
        v_variant_id := v_variant.id;
        v_variant_price := COALESCE(v_variant.discount_price, v_variant.price);
        v_variant_pack_label := v_variant.pack_label;
      END IF;
    END IF;

    -- Lock inventory row FOR UPDATE (atomic anti-oversell lock)
    SELECT * INTO v_inv
    FROM public.inventory
    WHERE product_id = v_prod.id
      AND (
        (v_variant_id IS NOT NULL AND variant_id = v_variant_id)
        OR variant_id IS NULL
      )
    ORDER BY (variant_id IS NULL) ASC, id ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory record missing for %.', v_prod.name USING ERRCODE = '22023';
    END IF;

    IF (v_inv.stock_qty - v_inv.reserved_qty) < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %).',
        v_prod.name, (v_inv.stock_qty - v_inv.reserved_qty), v_qty
        USING ERRCODE = 'P0001';
    END IF;

    -- Server-authoritative pricing (never reads client price)
    IF v_is_b2b_verified THEN
      IF v_qty < v_prod.moq_kg THEN
        RAISE EXCEPTION 'Minimum order quantity for % is % kg.', v_prod.name, v_prod.moq_kg USING ERRCODE = '22023';
      END IF;
      v_unit_price := CASE
        WHEN v_qty >= 50 AND v_prod.tier50_price IS NOT NULL THEN v_prod.tier50_price
        WHEN v_qty >= 25 AND v_prod.tier25_price IS NOT NULL THEN v_prod.tier25_price
        ELSE v_prod.wholesale_price
      END;
      v_pack_label := '1 kg';
    ELSIF v_variant_id IS NOT NULL THEN
      v_unit_price := v_variant_price;
      v_pack_label := v_variant_pack_label;
    ELSE
      v_weight_mult := CASE
        WHEN lower(v_pack_label) LIKE '%500%' THEN 4.5
        WHEN lower(v_pack_label) LIKE '%250%' THEN 2.35
        ELSE 1.0
      END;
      v_unit_price := ROUND(COALESCE(v_prod.discount_price, v_prod.base_price) * v_weight_mult, 2);
    END IF;

    v_line_total := ROUND(v_unit_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;

    -- Reserve stock inside the transaction
    UPDATE public.inventory
    SET reserved_qty = reserved_qty + v_qty, updated_at = now()
    WHERE id = v_inv.id;

    v_resolved_items := v_resolved_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_prod.id,
      'variant_id', v_variant_id,
      'inventory_id', v_inv.id,
      'custom_blend_id', NULL,
      'name', v_prod.name,
      'unit', v_pack_label,
      'qty', v_qty,
      'unit_price', v_unit_price,
      'line_total', v_line_total,
      'custom_blend_snapshot', NULL
    ));
  END LOOP;

  -- 4. Validate Coupon Server-Side
  IF p_coupon_code IS NOT NULL AND length(trim(p_coupon_code)) > 0 THEN
    SELECT * INTO v_offer
    FROM public.offers
    WHERE UPPER(code) = UPPER(trim(p_coupon_code))
      AND active = TRUE
      AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at >= now())
      AND used_count < max_uses
    FOR UPDATE;

    IF FOUND AND v_subtotal >= v_offer.min_order_value THEN
      IF v_offer.discount_type = 'percent' THEN
        v_discount := ROUND((v_subtotal * v_offer.discount_value) / 100.0, 2);
      ELSE
        v_discount := LEAST(v_subtotal, v_offer.discount_value);
      END IF;
      v_applied_coupon := v_offer.code;
      UPDATE public.offers SET used_count = used_count + 1 WHERE id = v_offer.id;
    END IF;
  END IF;

  -- 5. Delivery Fee & 5% GST
  IF lower(COALESCE(p_delivery_option, 'standard')) = 'express' THEN
    v_delivery_fee := 99;
  ELSIF (v_subtotal - v_discount) >= 999 OR v_is_b2b_verified THEN
    v_delivery_fee := 0;
  ELSE
    v_delivery_fee := 49;
  END IF;

  v_gst_tax := ROUND(GREATEST(0, v_subtotal - v_discount) * 0.05, 2);
  v_total := ROUND(GREATEST(0, v_subtotal - v_discount) + v_gst_tax + v_delivery_fee, 2);

  -- 6. Insert Order
  INSERT INTO public.orders (
    id, user_id, channel, business_id, customer_name, customer_email, customer_phone,
    delivery_address, delivery_option, subtotal, discount, gst_tax, delivery_fee, total,
    coupon_code, payment_method, payment_status, fulfilment_status, idempotency_key
  ) VALUES (
    v_order_id,
    p_user_id,
    CASE WHEN v_is_b2b_verified THEN 'B2B' ELSE 'D2C' END,
    v_b2b_id,
    COALESCE(NULLIF(p_delivery_address ->> 'name', ''), v_profile.name, 'Blendsy Customer'),
    COALESCE(NULLIF(p_delivery_address ->> 'email', ''), v_profile.email),
    COALESCE(NULLIF(p_delivery_address ->> 'phone', ''), v_profile.phone),
    COALESCE(p_delivery_address, '{}'::jsonb),
    CASE WHEN lower(COALESCE(p_delivery_option, 'standard')) = 'express' THEN 'express' ELSE 'standard' END,
    v_subtotal, v_discount, v_gst_tax, v_delivery_fee, v_total,
    v_applied_coupon,
    COALESCE(NULLIF(p_payment_method, ''), 'Razorpay'),
    CASE WHEN lower(COALESCE(p_payment_method, '')) = 'cash on delivery' THEN 'COD_Pending' ELSE 'Pending' END,
    CASE WHEN lower(COALESCE(p_payment_method, '')) = 'cash on delivery' THEN 'Order Placed' ELSE 'Pending' END,
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  );

  -- 7. Insert Order Items & Stock Reservations
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_resolved_items)
  LOOP
    INSERT INTO public.order_items (
      order_id, product_id, variant_id, custom_blend_id, name, unit, qty, unit_price, line_total, custom_blend_snapshot
    ) VALUES (
      v_order_id,
      NULLIF(v_item ->> 'product_id', '')::BIGINT,
      NULLIF(v_item ->> 'variant_id', '')::BIGINT,
      NULLIF(v_item ->> 'custom_blend_id', '')::UUID,
      v_item ->> 'name',
      v_item ->> 'unit',
      (v_item ->> 'qty')::INT,
      (v_item ->> 'unit_price')::NUMERIC(12,2),
      (v_item ->> 'line_total')::NUMERIC(12,2),
      v_item -> 'custom_blend_snapshot'
    );

    IF NULLIF(v_item ->> 'inventory_id', '') IS NOT NULL THEN
      INSERT INTO public.stock_reservations (order_id, inventory_id, qty, status, expires_at)
      VALUES (v_order_id, (v_item ->> 'inventory_id')::BIGINT, (v_item ->> 'qty')::INT, 'reserved', v_expires_at);
    END IF;
  END LOOP;

  -- 8. Insert Status History & Pending Payment Row
  INSERT INTO public.order_status_history (order_id, status, note, actor_email)
  VALUES (v_order_id, 'Pending', 'Order created & stock reserved atomically', v_profile.email);

  INSERT INTO public.payments (
    order_id, user_id, provider, amount_paise, currency, status, idempotency_key
  ) VALUES (
    v_order_id,
    p_user_id,
    CASE WHEN lower(COALESCE(p_payment_method, '')) = 'cash on delivery' THEN 'cod' ELSE 'razorpay' END,
    ROUND(v_total * 100)::BIGINT,
    'INR',
    'created',
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  ) RETURNING id INTO v_payment_id;

  -- If Cash on Delivery, commit reservation immediately
  IF lower(COALESCE(p_payment_method, '')) = 'cash on delivery' THEN
    UPDATE public.inventory i
    SET stock_qty = i.stock_qty - sr.qty,
        reserved_qty = GREATEST(0, i.reserved_qty - sr.qty),
        updated_at = now()
    FROM public.stock_reservations sr
    WHERE sr.order_id = v_order_id
      AND sr.status = 'reserved'
      AND sr.inventory_id = i.id;

    UPDATE public.stock_reservations SET status = 'committed', updated_at = now()
    WHERE order_id = v_order_id AND status = 'reserved';
  END IF;

  RETURN jsonb_build_object(
    'idempotent', FALSE,
    'order_id', v_order_id,
    'payment_id', v_payment_id,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'gst_tax', v_gst_tax,
    'delivery_fee', v_delivery_fee,
    'total', v_total,
    'amount_paise', ROUND(v_total * 100)::BIGINT,
    'coupon_code', v_applied_coupon,
    'reservation_expires_at', v_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_order_and_reserve_stock(UUID, TEXT, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_and_reserve_stock(UUID, TEXT, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, INT) TO service_role;

NOTIFY pgrst, 'reload schema';
