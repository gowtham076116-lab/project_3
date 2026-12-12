-- =============================================================================
-- Migration 0002: Catalog, Variants, Images, Inventory, CMS & Outbox
-- =============================================================================

-- 1. Categories
CREATE TABLE IF NOT EXISTS public.categories (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Products
CREATE TABLE IF NOT EXISTS public.products (
  id BIGSERIAL PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id BIGINT REFERENCES public.categories(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  subcategory TEXT NOT NULL DEFAULT '',
  collections JSONB NOT NULL DEFAULT '[]'::jsonb,
  unit TEXT NOT NULL DEFAULT '100 g',
  pack_sizes JSONB NOT NULL DEFAULT '["100 g","250 g"]'::jsonb,
  heat TEXT NOT NULL DEFAULT 'Medium',
  note TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT 'Grade-1 Commercial',
  variety TEXT NOT NULL DEFAULT '',
  processing_type TEXT NOT NULL DEFAULT 'Small-batch stone milled',
  mesh_size TEXT NOT NULL DEFAULT '40-60 mesh',
  moisture_spec TEXT NOT NULL DEFAULT '<= 8.5%',
  storage_info TEXT NOT NULL DEFAULT 'Store in a cool, dry airtight jar away from sunlight',
  primary_image_url TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#6E432C',
  palette TEXT NOT NULL DEFAULT 'cacao',
  base_price NUMERIC(12,2) NOT NULL CHECK (base_price >= 0),
  mrp NUMERIC(12,2) CHECK (mrp IS NULL OR mrp >= 0),
  discount_price NUMERIC(12,2) CHECK (discount_price IS NULL OR discount_price >= 0),
  wholesale_price NUMERIC(12,2) NOT NULL DEFAULT 480 CHECK (wholesale_price >= 0),
  moq_kg INT NOT NULL DEFAULT 5 CHECK (moq_kg > 0),
  tier25_price NUMERIC(12,2),
  tier50_price NUMERIC(12,2),
  purchasable BOOLEAN NOT NULL DEFAULT TRUE,
  bestseller BOOLEAN NOT NULL DEFAULT FALSE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  trending BOOLEAN NOT NULL DEFAULT FALSE,
  d2c_exclusive BOOLEAN NOT NULL DEFAULT FALSE,
  b2b_highlight BOOLEAN NOT NULL DEFAULT FALSE,
  published BOOLEAN NOT NULL DEFAULT TRUE,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  source_type TEXT NOT NULL DEFAULT 'admin' CHECK (source_type IN ('admin', 'creator')),
  creator_id UUID,
  creator_name TEXT NOT NULL DEFAULT '',
  submission_id BIGINT,
  benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
  recipes JSONB NOT NULL DEFAULT '[]'::jsonb,
  usp TEXT NOT NULL DEFAULT '',
  promo_starts_at TIMESTAMPTZ,
  promo_ends_at TIMESTAMPTZ,
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_published ON public.products (published, archived);
CREATE INDEX IF NOT EXISTS idx_products_kind ON public.products (kind);
CREATE INDEX IF NOT EXISTS idx_products_creator ON public.products (creator_id) WHERE creator_id IS NOT NULL;

-- 3. Product Variants (Pack Sizes & Authoritative Server Prices)
CREATE TABLE IF NOT EXISTS public.product_variants (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  pack_label TEXT NOT NULL,
  weight_grams INT NOT NULL CHECK (weight_grams > 0),
  sku_suffix TEXT NOT NULL DEFAULT '',
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  mrp NUMERIC(12,2),
  discount_price NUMERIC(12,2),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, pack_label)
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product ON public.product_variants (product_id, active);

-- 4. Product Images (Cloudflare R2 Object Keys + CDN URLs)
CREATE TABLE IF NOT EXISTS public.product_images (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product ON public.product_images (product_id, sort_order);

-- 5. Inventory (Finished Goods Stock + Atomic Reservations)
CREATE TABLE IF NOT EXISTS public.inventory (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id BIGINT REFERENCES public.product_variants(id) ON DELETE CASCADE,
  stock_qty INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reserved_qty INT NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  min_stock_level INT NOT NULL DEFAULT 10 CHECK (min_stock_level >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reserved_qty <= stock_qty)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_product_null_variant
  ON public.inventory (product_id) WHERE variant_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_product_variant
  ON public.inventory (product_id, variant_id) WHERE variant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_low_stock ON public.inventory (stock_qty, min_stock_level);

-- 6. Raw Ingredients
CREATE TABLE IF NOT EXISTS public.ingredients (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  supplier TEXT NOT NULL DEFAULT 'Malabar Spice Growers Collective',
  origin TEXT NOT NULL DEFAULT 'Kerala & Malabar, India',
  grade TEXT NOT NULL DEFAULT 'Grade-A Export',
  moisture_spec TEXT NOT NULL DEFAULT '<= 9.0%',
  notes TEXT NOT NULL DEFAULT '',
  purchase_cost NUMERIC(12,2) NOT NULL DEFAULT 320 CHECK (purchase_cost >= 0),
  available_qty NUMERIC(12,3) NOT NULL DEFAULT 40 CHECK (available_qty >= 0),
  unit TEXT NOT NULL DEFAULT 'kg',
  min_stock_level NUMERIC(12,3) NOT NULL DEFAULT 10 CHECK (min_stock_level >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Quality & Traceability Batches (COA Documents on R2)
CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id BIGSERIAL PRIMARY KEY,
  batch_code TEXT NOT NULL UNIQUE,
  lot_number TEXT NOT NULL,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  ingredient_id BIGINT REFERENCES public.ingredients(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  supplier TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT 'Grade-A',
  received_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE NOT NULL,
  qty_received NUMERIC(12,3) NOT NULL DEFAULT 0,
  qty_remaining NUMERIC(12,3) NOT NULL DEFAULT 0,
  quality_status TEXT NOT NULL DEFAULT 'Approved',
  moisture_result TEXT NOT NULL DEFAULT '7.2% (Spec <= 9%)',
  volatile_oil TEXT NOT NULL DEFAULT '2.8% v/w',
  aflatoxin TEXT NOT NULL DEFAULT 'Not Detected (< 2 ppb)',
  micro_status TEXT NOT NULL DEFAULT 'PASS · ISO 22000 Lab',
  coa_url TEXT NOT NULL DEFAULT '',
  coa_r2_key TEXT NOT NULL DEFAULT '',
  coa_filename TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_batches_lot ON public.inventory_batches (lot_number);
CREATE INDEX IF NOT EXISTS idx_inventory_batches_expiry ON public.inventory_batches (expiry_date);

-- 8. Stock Movements Ledger
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id BIGSERIAL PRIMARY KEY,
  ingredient_id BIGINT REFERENCES public.ingredients(id) ON DELETE SET NULL,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  batch_id BIGINT REFERENCES public.inventory_batches(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  movement_type TEXT NOT NULL,
  qty_delta NUMERIC(12,3) NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kg',
  note TEXT NOT NULL DEFAULT '',
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON public.stock_movements (created_at DESC);

-- 9. Offers / Coupons
CREATE TABLE IF NOT EXISTS public.offers (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  discount_type TEXT NOT NULL DEFAULT 'percent' CHECK (discount_type IN ('percent', 'flat')),
  discount_value NUMERIC(12,2) NOT NULL CHECK (discount_value > 0),
  min_order_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (min_order_value >= 0),
  max_uses INT NOT NULL DEFAULT 1000 CHECK (max_uses > 0),
  used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  creator_campaign_id BIGINT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offers_code_upper ON public.offers (UPPER(code)) WHERE active = TRUE;

-- 10. Editorial Lookbook Stories
CREATE TABLE IF NOT EXISTS public.editorial_stories (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'Spice Stories',
  title TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT NOT NULL DEFAULT '',
  gallery JSONB NOT NULL DEFAULT '[]'::jsonb,
  video_url TEXT NOT NULL DEFAULT '',
  featured_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  related_recipes JSONB NOT NULL DEFAULT '[]'::jsonb,
  related_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  collection_cta TEXT NOT NULL DEFAULT 'Shop This Collection',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'scheduled', 'published')),
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  author TEXT NOT NULL DEFAULT 'Blendsy Editorial',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_editorial_stories_status ON public.editorial_stories (status, published_at DESC);

-- 11. Content Banners & Version History
CREATE TABLE IF NOT EXISTS public.content_banners (
  id BIGSERIAL PRIMARY KEY,
  portal TEXT NOT NULL DEFAULT 'D2C' CHECK (portal IN ('D2C', 'B2B', 'SHARED')),
  placement TEXT NOT NULL DEFAULT 'd2c_hero',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  cta_text TEXT NOT NULL DEFAULT 'Explore Now',
  cta_target TEXT NOT NULL DEFAULT 'Explore',
  desktop_image TEXT NOT NULL DEFAULT '',
  mobile_image TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  device_target TEXT NOT NULL DEFAULT 'all',
  bg_color TEXT NOT NULL DEFAULT '#29201D',
  text_align TEXT NOT NULL DEFAULT 'left',
  image_position TEXT NOT NULL DEFAULT 'center',
  alt_text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'live', 'archived')),
  priority INT NOT NULL DEFAULT 10,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  published_by TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_banners_portal ON public.content_banners (portal, placement, status);

CREATE TABLE IF NOT EXISTS public.content_banner_versions (
  id BIGSERIAL PRIMARY KEY,
  banner_id BIGINT NOT NULL REFERENCES public.content_banners(id) ON DELETE CASCADE,
  version_number INT NOT NULL DEFAULT 1,
  snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  saved_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Merchandising Collections & Events
CREATE TABLE IF NOT EXISTS public.merchandising_collections (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  collection_type TEXT NOT NULL DEFAULT 'trending_week',
  portal TEXT NOT NULL DEFAULT 'D2C',
  subtitle TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'live', 'paused')),
  priority INT NOT NULL DEFAULT 10,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.content_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  portal TEXT NOT NULL DEFAULT 'D2C',
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_events_created ON public.content_events (event_type, created_at DESC);

-- 13. Google Sheets Outbox Table (Secondary Copy Sync — Zero PII / Secrets)
CREATE TABLE IF NOT EXISTS public.product_sheet_outbox (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('PRODUCT_UPSERT', 'PRODUCT_DELETE', 'STOCK_SYNC')),
  product_id BIGINT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'dead_letter')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT NOT NULL DEFAULT '',
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_sheet_outbox_pending
  ON public.product_sheet_outbox (status, next_retry_at)
  WHERE status IN ('pending', 'failed');

-- Updated-at triggers
DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_product_variants_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_updated_at BEFORE UPDATE ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_inventory_updated_at ON public.inventory;
CREATE TRIGGER trg_inventory_updated_at BEFORE UPDATE ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_ingredients_updated_at ON public.ingredients;
CREATE TRIGGER trg_ingredients_updated_at BEFORE UPDATE ON public.ingredients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_editorial_stories_updated_at ON public.editorial_stories;
CREATE TRIGGER trg_editorial_stories_updated_at BEFORE UPDATE ON public.editorial_stories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_content_banners_updated_at ON public.content_banners;
CREATE TRIGGER trg_content_banners_updated_at BEFORE UPDATE ON public.content_banners FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_merchandising_collections_updated_at ON public.merchandising_collections;
CREATE TRIGGER trg_merchandising_collections_updated_at BEFORE UPDATE ON public.merchandising_collections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
