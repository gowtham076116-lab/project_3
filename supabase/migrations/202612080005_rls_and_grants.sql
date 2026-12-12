-- =============================================================================
-- Migration 0005: Row Level Security (100% of Public Tables) & RBAC Helpers
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Security-Definer RBAC & Identity Helper Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_role(p_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = p_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role('super_admin');
$$;

CREATE OR REPLACE FUNCTION public.has_staff_perm(p_module TEXT, p_action TEXT DEFAULT 'view')
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      LEFT JOIN public.staff_roles sr ON sr.id = p.staff_role_id
      WHERE p.id = auth.uid()
        AND p.is_staff = TRUE
        AND p.status = 'active'
        AND (
          COALESCE((p.custom_permissions -> p_module ->> p_action)::boolean, FALSE) = TRUE
          OR COALESCE((sr.permissions -> p_module ->> p_action)::boolean, FALSE) = TRUE
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_verified_creator()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.creators c
    JOIN public.user_roles ur ON ur.user_id = c.user_id AND ur.role = 'creator'
    WHERE c.user_id = auth.uid()
      AND c.approval_status = 'approved'
      AND c.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.my_creator_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id
  FROM public.creators c
  WHERE c.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.my_business_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id
  FROM public.b2b_businesses b
  WHERE b.owner_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_approved_b2b()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.b2b_businesses b
    JOIN public.user_roles ur ON ur.user_id = b.owner_user_id AND ur.role = 'b2b'
    WHERE b.owner_user_id = auth.uid()
      AND b.kyc_status = 'approved'
      AND b.account_status = 'active'
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. Enable RLS on EVERY Table in public Schema
-- -----------------------------------------------------------------------------
ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_banner_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchandising_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_sheet_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_blends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pantry_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_product_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_approval_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 3. Defense-in-Depth Table Grants (Revoke dangerous direct write grants)
-- -----------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE ON public.user_roles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.products FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.product_variants FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.product_images FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.inventory FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.stock_reservations FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.order_items FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.order_status_history FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
REVOKE ALL ON public.webhook_events FROM anon, authenticated;
REVOKE ALL ON public.product_sheet_outbox FROM anon, authenticated;
REVOKE ALL ON public.notification_logs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.offers FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.creator_commissions FROM anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Explicit RLS Policies (USING & WITH CHECK)
-- -----------------------------------------------------------------------------

-- profiles: strict owner-read & non-privileged owner-update (trigger enforces columns)
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.has_staff_perm('customers', 'view')
    OR public.has_staff_perm('staff_management', 'view')
  );

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- user_roles: read own roles or staff_management:view; NEVER client writable
DROP POLICY IF EXISTS user_roles_select ON public.user_roles;
CREATE POLICY user_roles_select ON public.user_roles FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.has_staff_perm('staff_management', 'view')
  );

-- staff_roles & staff_login_history
DROP POLICY IF EXISTS staff_roles_select ON public.staff_roles;
CREATE POLICY staff_roles_select ON public.staff_roles FOR SELECT
  USING (
    public.has_staff_perm('staff_management', 'view')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.staff_role_id = staff_roles.id)
  );

DROP POLICY IF EXISTS staff_login_history_select ON public.staff_login_history;
CREATE POLICY staff_login_history_select ON public.staff_login_history FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.has_staff_perm('staff_management', 'view')
  );

-- staff_tasks
DROP POLICY IF EXISTS staff_tasks_select ON public.staff_tasks;
CREATE POLICY staff_tasks_select ON public.staff_tasks FOR SELECT
  USING (
    assigned_to_id = auth.uid()
    OR public.has_staff_perm('staff_management', 'view')
  );

-- addresses (strictly owner-scoped CRUD)
DROP POLICY IF EXISTS addresses_select_own ON public.addresses;
CREATE POLICY addresses_select_own ON public.addresses FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS addresses_insert_own ON public.addresses;
CREATE POLICY addresses_insert_own ON public.addresses FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS addresses_update_own ON public.addresses;
CREATE POLICY addresses_update_own ON public.addresses FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS addresses_delete_own ON public.addresses;
CREATE POLICY addresses_delete_own ON public.addresses FOR DELETE USING (user_id = auth.uid());

-- audit_logs (read-only for staff_management:view, strictly append-only via service_role)
DROP POLICY IF EXISTS audit_logs_select ON public.audit_logs;
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT
  USING (public.has_staff_perm('staff_management', 'view'));

-- categories, products, product_variants, product_images (public read published only)
DROP POLICY IF EXISTS categories_select ON public.categories;
CREATE POLICY categories_select ON public.categories FOR SELECT
  USING (active = TRUE OR public.has_staff_perm('products', 'view'));

DROP POLICY IF EXISTS products_select ON public.products;
CREATE POLICY products_select ON public.products FOR SELECT
  USING (
    (published = TRUE AND archived = FALSE)
    OR public.has_staff_perm('products', 'view')
    OR creator_id = public.my_creator_id()
  );

DROP POLICY IF EXISTS product_variants_select ON public.product_variants;
CREATE POLICY product_variants_select ON public.product_variants FOR SELECT
  USING (
    (active = TRUE AND EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_variants.product_id AND p.published = TRUE AND p.archived = FALSE
    ))
    OR public.has_staff_perm('products', 'view')
  );

DROP POLICY IF EXISTS product_images_select ON public.product_images;
CREATE POLICY product_images_select ON public.product_images FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_images.product_id AND p.published = TRUE AND p.archived = FALSE
    )
    OR public.has_staff_perm('products', 'view')
  );

-- inventory (public can read availability for published products; writes strictly RPC/service_role)
DROP POLICY IF EXISTS inventory_select ON public.inventory;
CREATE POLICY inventory_select ON public.inventory FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = inventory.product_id AND p.published = TRUE AND p.archived = FALSE
    )
    OR public.has_staff_perm('inventory', 'view')
    OR public.has_staff_perm('products', 'view')
  );

-- ingredients, stock_movements, stock_reservations
DROP POLICY IF EXISTS ingredients_select ON public.ingredients;
CREATE POLICY ingredients_select ON public.ingredients FOR SELECT
  USING (public.has_staff_perm('inventory', 'view') OR public.has_staff_perm('raw_materials', 'view'));

DROP POLICY IF EXISTS stock_movements_select ON public.stock_movements;
CREATE POLICY stock_movements_select ON public.stock_movements FOR SELECT
  USING (public.has_staff_perm('inventory', 'view') OR public.has_staff_perm('raw_materials', 'view'));

DROP POLICY IF EXISTS stock_reservations_select ON public.stock_reservations;
CREATE POLICY stock_reservations_select ON public.stock_reservations FOR SELECT
  USING (public.has_staff_perm('inventory', 'view') OR public.has_staff_perm('orders', 'view'));

-- inventory_batches
DROP POLICY IF EXISTS inventory_batches_select ON public.inventory_batches;
CREATE POLICY inventory_batches_select ON public.inventory_batches FOR SELECT
  USING (
    public.has_staff_perm('production', 'view')
    OR public.has_staff_perm('inventory', 'view')
    OR (public.is_approved_b2b() AND quality_status = 'Approved')
  );

-- offers (admin sales only; customer validation goes through Edge Function)
DROP POLICY IF EXISTS offers_select ON public.offers;
CREATE POLICY offers_select ON public.offers FOR SELECT
  USING (public.has_staff_perm('sales', 'view'));

-- editorial_stories, content_banners, merchandising_collections
DROP POLICY IF EXISTS editorial_stories_select ON public.editorial_stories;
CREATE POLICY editorial_stories_select ON public.editorial_stories FOR SELECT
  USING (status = 'published' OR public.has_staff_perm('settings', 'view'));

DROP POLICY IF EXISTS content_banners_select ON public.content_banners;
CREATE POLICY content_banners_select ON public.content_banners FOR SELECT
  USING (status = 'live' OR public.has_staff_perm('settings', 'view'));

DROP POLICY IF EXISTS content_banner_versions_select ON public.content_banner_versions;
CREATE POLICY content_banner_versions_select ON public.content_banner_versions FOR SELECT
  USING (public.has_staff_perm('settings', 'view'));

DROP POLICY IF EXISTS merchandising_collections_select ON public.merchandising_collections;
CREATE POLICY merchandising_collections_select ON public.merchandising_collections FOR SELECT
  USING (status = 'live' OR public.has_staff_perm('settings', 'view'));

DROP POLICY IF EXISTS content_events_select ON public.content_events;
CREATE POLICY content_events_select ON public.content_events FOR SELECT
  USING (public.has_staff_perm('analytics', 'view') OR public.has_staff_perm('settings', 'view'));

-- carts & cart_items (strictly owner-scoped)
DROP POLICY IF EXISTS carts_all_own ON public.carts;
CREATE POLICY carts_all_own ON public.carts FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS cart_items_all_own ON public.cart_items;
CREATE POLICY cart_items_all_own ON public.cart_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.user_id = auth.uid()));

-- wishlist_items & pantry_items (strictly owner-scoped)
DROP POLICY IF EXISTS wishlist_all_own ON public.wishlist_items;
CREATE POLICY wishlist_all_own ON public.wishlist_items FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS pantry_all_own ON public.pantry_items;
CREATE POLICY pantry_all_own ON public.pantry_items FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- custom_blends (read own or blend_lab staff; delete own un-ordered only; inserts via server for pricing)
DROP POLICY IF EXISTS custom_blends_select ON public.custom_blends;
CREATE POLICY custom_blends_select ON public.custom_blends FOR SELECT
  USING (user_id = auth.uid() OR public.has_staff_perm('blend_lab', 'view'));

DROP POLICY IF EXISTS custom_blends_delete_own ON public.custom_blends;
CREATE POLICY custom_blends_delete_own ON public.custom_blends FOR DELETE
  USING (user_id = auth.uid() AND order_id IS NULL);

-- orders, order_items, order_status_history (strictly owner read or orders:view; zero direct client writes)
DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders FOR SELECT
  USING (user_id = auth.uid() OR public.has_staff_perm('orders', 'view'));

DROP POLICY IF EXISTS order_items_select ON public.order_items;
CREATE POLICY order_items_select ON public.order_items FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid())
    OR public.has_staff_perm('orders', 'view')
  );

DROP POLICY IF EXISTS order_status_history_select ON public.order_status_history;
CREATE POLICY order_status_history_select ON public.order_status_history FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_status_history.order_id AND o.user_id = auth.uid())
    OR public.has_staff_perm('orders', 'view')
  );

-- payments (strictly owner read or sales:view; zero client writes)
DROP POLICY IF EXISTS payments_select ON public.payments;
CREATE POLICY payments_select ON public.payments FOR SELECT
  USING (user_id = auth.uid() OR public.has_staff_perm('sales', 'view'));

-- subscription_plans, subscriptions, subscription_deliveries
DROP POLICY IF EXISTS subscription_plans_select ON public.subscription_plans;
CREATE POLICY subscription_plans_select ON public.subscription_plans FOR SELECT
  USING (active = TRUE OR public.has_staff_perm('sales', 'view'));

DROP POLICY IF EXISTS subscriptions_select ON public.subscriptions;
CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT
  USING (user_id = auth.uid() OR public.has_staff_perm('sales', 'view'));

DROP POLICY IF EXISTS subscription_deliveries_select ON public.subscription_deliveries;
CREATE POLICY subscription_deliveries_select ON public.subscription_deliveries FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.id = subscription_deliveries.subscription_id AND s.user_id = auth.uid())
    OR public.has_staff_perm('sales', 'view')
  );

-- b2b_businesses & b2b_requests (strictly owner or customers:view)
DROP POLICY IF EXISTS b2b_businesses_select ON public.b2b_businesses;
CREATE POLICY b2b_businesses_select ON public.b2b_businesses FOR SELECT
  USING (owner_user_id = auth.uid() OR public.has_staff_perm('customers', 'view'));

DROP POLICY IF EXISTS b2b_requests_select ON public.b2b_requests;
CREATE POLICY b2b_requests_select ON public.b2b_requests FOR SELECT
  USING (
    user_id = auth.uid()
    OR business_id = public.my_business_id()
    OR public.has_staff_perm('customers', 'view')
  );

-- creators & creator studio tables (raw creators table restricted; public uses public_creators_view/catalog EF)
DROP POLICY IF EXISTS creators_select ON public.creators;
CREATE POLICY creators_select ON public.creators FOR SELECT
  USING (user_id = auth.uid() OR public.has_staff_perm('recipes', 'view'));

DROP POLICY IF EXISTS creator_submissions_select ON public.creator_product_submissions;
CREATE POLICY creator_submissions_select ON public.creator_product_submissions FOR SELECT
  USING (creator_user_id = auth.uid() OR public.has_staff_perm('recipes', 'view'));

DROP POLICY IF EXISTS product_approval_history_select ON public.product_approval_history;
CREATE POLICY product_approval_history_select ON public.product_approval_history FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.creator_product_submissions s WHERE s.id = product_approval_history.submission_id AND s.creator_user_id = auth.uid())
    OR public.has_staff_perm('recipes', 'view')
  );

DROP POLICY IF EXISTS creator_commissions_select ON public.creator_commissions;
CREATE POLICY creator_commissions_select ON public.creator_commissions FOR SELECT
  USING (creator_id = public.my_creator_id() OR public.has_staff_perm('recipes', 'view'));

DROP POLICY IF EXISTS creator_collections_select ON public.creator_collections;
CREATE POLICY creator_collections_select ON public.creator_collections FOR SELECT
  USING (active = TRUE OR creator_id = public.my_creator_id() OR public.has_staff_perm('recipes', 'view'));

DROP POLICY IF EXISTS creator_campaigns_select ON public.creator_campaigns;
CREATE POLICY creator_campaigns_select ON public.creator_campaigns FOR SELECT
  USING (creator_id = public.my_creator_id() OR public.has_staff_perm('recipes', 'view'));

DROP POLICY IF EXISTS creator_messages_select ON public.creator_messages;
CREATE POLICY creator_messages_select ON public.creator_messages FOR SELECT
  USING (
    sender_user_id = auth.uid()
    OR creator_id = public.my_creator_id()
    OR public.has_staff_perm('recipes', 'view')
  );

DROP POLICY IF EXISTS creator_messages_insert ON public.creator_messages;
CREATE POLICY creator_messages_insert ON public.creator_messages FOR INSERT
  WITH CHECK (sender_user_id = auth.uid());

DROP POLICY IF EXISTS creator_analytics_select ON public.creator_analytics_events;
CREATE POLICY creator_analytics_select ON public.creator_analytics_events FOR SELECT
  USING (creator_id = public.my_creator_id() OR public.has_staff_perm('analytics', 'view') OR public.has_staff_perm('recipes', 'view'));

-- support_tickets (strictly owner or notifications:view)
DROP POLICY IF EXISTS support_tickets_select ON public.support_tickets;
CREATE POLICY support_tickets_select ON public.support_tickets FOR SELECT
  USING (user_id = auth.uid() OR public.has_staff_perm('notifications', 'view'));

DROP POLICY IF EXISTS support_tickets_insert ON public.support_tickets;
CREATE POLICY support_tickets_insert ON public.support_tickets FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- product_reviews
DROP POLICY IF EXISTS product_reviews_select ON public.product_reviews;
CREATE POLICY product_reviews_select ON public.product_reviews FOR SELECT
  USING (status = 'approved' OR user_id = auth.uid() OR public.has_staff_perm('customers', 'view'));

DROP POLICY IF EXISTS product_reviews_insert ON public.product_reviews;
CREATE POLICY product_reviews_insert ON public.product_reviews FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- user_notifications (owner read & mark-read only; server inserts)
DROP POLICY IF EXISTS user_notifications_select ON public.user_notifications;
CREATE POLICY user_notifications_select ON public.user_notifications FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_notifications_update_read ON public.user_notifications;
CREATE POLICY user_notifications_update_read ON public.user_notifications FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- saved_reports & store_settings
DROP POLICY IF EXISTS saved_reports_select ON public.saved_reports;
CREATE POLICY saved_reports_select ON public.saved_reports FOR SELECT
  USING (public.has_staff_perm('reports', 'view'));

DROP POLICY IF EXISTS store_settings_select ON public.store_settings;
CREATE POLICY store_settings_select ON public.store_settings FOR SELECT
  USING (public.has_staff_perm('settings', 'view'));

-- Internal operational tables (webhook_events, product_sheet_outbox, notification_logs):
-- RLS enabled + zero anon/authenticated policies => strictly service_role only.
