-- =============================================================================
-- Migration 0004: B2B Portal, Creator Ecosystem, Support, Notifications & BI
-- =============================================================================

-- 1. B2B Businesses & KYC
CREATE TABLE IF NOT EXISTS public.b2b_businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT 'HoReCa / Foodservice',
  contact_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  fssai TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  pricing_tier TEXT NOT NULL DEFAULT 'Standard Wholesale',
  kyc_status TEXT NOT NULL DEFAULT 'pending' CHECK (kyc_status IN ('pending', 'approved', 'rejected')),
  kyc_notes TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  docs JSONB NOT NULL DEFAULT '[]'::jsonb,
  team_members JSONB NOT NULL DEFAULT '[]'::jsonb,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_b2b_businesses_kyc ON public.b2b_businesses (kyc_status);

-- Wire deferred FK on profiles.business_id & orders.business_id
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS fk_profiles_business_id;
ALTER TABLE public.profiles
  ADD CONSTRAINT fk_profiles_business_id
  FOREIGN KEY (business_id) REFERENCES public.b2b_businesses(id) ON DELETE SET NULL;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS fk_orders_business_id;
ALTER TABLE public.orders
  ADD CONSTRAINT fk_orders_business_id
  FOREIGN KEY (business_id) REFERENCES public.b2b_businesses(id) ON DELETE SET NULL;

-- 2. B2B Requests (RFQs, Samples, Private Label, Manufacturing, Export, Partner Intros)
CREATE TABLE IF NOT EXISTS public.b2b_requests (
  id TEXT PRIMARY KEY,
  business_id UUID REFERENCES public.b2b_businesses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('rfq', 'sample', 'private_label', 'custom_manufacturing', 'partner_intro', 'export_partnership')),
  business_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  quoted_rate NUMERIC(12,2),
  quoted_amount NUMERIC(12,2),
  counter_rate NUMERIC(12,2),
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 5,
  valid_until DATE,
  shipping_destination TEXT NOT NULL DEFAULT '',
  pipeline_stage TEXT NOT NULL DEFAULT 'New enquiry',
  negotiation JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Quoted', 'Countered', 'Approved', 'Converted', 'Rejected')),
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_b2b_requests_business ON public.b2b_requests (business_id, status);
CREATE INDEX IF NOT EXISTS idx_b2b_requests_user ON public.b2b_requests (user_id, created_at DESC);

-- 3. Creators Ecosystem
CREATE TABLE IF NOT EXISTS public.creators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  handle TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '/products/image-10.jpg',
  speciality TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  social_links TEXT NOT NULL DEFAULT '',
  commission_rate NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (commission_rate >= 0 AND commission_rate <= 60),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'info_requested')),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'revoked')),
  verified_email BOOLEAN NOT NULL DEFAULT FALSE,
  invitation_status TEXT NOT NULL DEFAULT 'not_sent',
  invite_token_hash TEXT NOT NULL DEFAULT '',
  invited_at TIMESTAMPTZ,
  rejection_reason TEXT NOT NULL DEFAULT '',
  total_earnings NUMERIC(12,2) NOT NULL DEFAULT 0,
  admin_notes TEXT NOT NULL DEFAULT '',
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creators_status ON public.creators (approval_status, account_status);

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS fk_products_creator_id;
ALTER TABLE public.products
  ADD CONSTRAINT fk_products_creator_id
  FOREIGN KEY (creator_id) REFERENCES public.creators(id) ON DELETE SET NULL;

-- 4. Creator Product Submissions & Approval History
CREATE TABLE IF NOT EXISTS public.creator_product_submissions (
  id BIGSERIAL PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  creator_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  creator_name TEXT NOT NULL,
  creator_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Submitted', 'Under Review', 'Changes Requested', 'Approved', 'Published', 'Rejected')),
  original_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  revised_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Regional & Traditional',
  ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  video_url TEXT NOT NULL DEFAULT '',
  variants JSONB NOT NULL DEFAULT '[]'::jsonb,
  suggested_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (suggested_price >= 0),
  approved_price NUMERIC(12,2),
  benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
  recipe_suggestions JSONB NOT NULL DEFAULT '[]'::jsonb,
  usp TEXT NOT NULL DEFAULT '',
  creator_notes TEXT NOT NULL DEFAULT '',
  admin_feedback TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  published_product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creator_submissions_creator ON public.creator_product_submissions (creator_id, status);

CREATE TABLE IF NOT EXISTS public.product_approval_history (
  id BIGSERIAL PRIMARY KEY,
  submission_id BIGINT NOT NULL REFERENCES public.creator_product_submissions(id) ON DELETE CASCADE,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Creator Commissions, Collections, Campaigns, Messages & Analytics
CREATE TABLE IF NOT EXISTS public.creator_commissions (
  id BIGSERIAL PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL DEFAULT '',
  gross_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  commission_rate NUMERIC(5,4) NOT NULL DEFAULT 0.10,
  commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  payout_status TEXT NOT NULL DEFAULT 'Pending' CHECK (payout_status IN ('Pending', 'Approved', 'Paid', 'Reversed')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (creator_id, order_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_commissions_creator ON public.creator_commissions (creator_id, payout_status);

CREATE TABLE IF NOT EXISTS public.creator_collections (
  id BIGSERIAL PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_campaigns (
  id BIGSERIAL PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  campaign_type TEXT NOT NULL DEFAULT 'Seasonal Drop',
  discount_code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active',
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  clicks INT NOT NULL DEFAULT 0,
  conversions INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_email TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creator_messages_creator ON public.creator_messages (creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.creator_analytics_events (
  id BIGSERIAL PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  submission_id BIGINT,
  visitor_id TEXT NOT NULL DEFAULT '',
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'click', 'add_to_cart', 'purchase')),
  revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
  order_id TEXT NOT NULL DEFAULT '',
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creator_analytics_creator ON public.creator_analytics_events (creator_id, created_at DESC);

-- 6. Support Tickets, Reviews, Notifications, Reports & Store Settings
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'D2C' CHECK (source IN ('D2C', 'B2B')),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  priority TEXT NOT NULL DEFAULT 'Standard (24h)',
  subject TEXT NOT NULL,
  reference_id TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'New',
  replies JSONB NOT NULL DEFAULT '[]'::jsonb,
  internal_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_reply TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'general',
  destination TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON public.user_notifications (user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id BIGSERIAL PRIMARY KEY,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  event_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status TEXT NOT NULL DEFAULT 'logged_fallback',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saved_reports (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  report_type TEXT NOT NULL,
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  schedule_cadence TEXT NOT NULL DEFAULT 'none',
  last_run_at TIMESTAMPTZ,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Public-safe Creator directory view (never exposes creator email, invite_token_hash, or admin_notes)
CREATE OR REPLACE VIEW public.public_creators_view AS
SELECT
  id,
  name,
  handle,
  avatar_url,
  speciality,
  location,
  bio,
  social_links,
  created_at
FROM public.creators
WHERE approval_status = 'approved'
  AND account_status = 'active';

-- Triggers
DROP TRIGGER IF EXISTS trg_b2b_businesses_updated_at ON public.b2b_businesses;
CREATE TRIGGER trg_b2b_businesses_updated_at BEFORE UPDATE ON public.b2b_businesses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_b2b_requests_updated_at ON public.b2b_requests;
CREATE TRIGGER trg_b2b_requests_updated_at BEFORE UPDATE ON public.b2b_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_creators_updated_at ON public.creators;
CREATE TRIGGER trg_creators_updated_at BEFORE UPDATE ON public.creators FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_creator_submissions_updated_at ON public.creator_product_submissions;
CREATE TRIGGER trg_creator_submissions_updated_at BEFORE UPDATE ON public.creator_product_submissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_creator_collections_updated_at ON public.creator_collections;
CREATE TRIGGER trg_creator_collections_updated_at BEFORE UPDATE ON public.creator_collections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_creator_campaigns_updated_at ON public.creator_campaigns;
CREATE TRIGGER trg_creator_campaigns_updated_at BEFORE UPDATE ON public.creator_campaigns FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_store_settings_updated_at ON public.store_settings;
CREATE TRIGGER trg_store_settings_updated_at BEFORE UPDATE ON public.store_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
