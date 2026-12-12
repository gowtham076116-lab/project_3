-- =============================================================================
-- Migration 202612090002: Seed All Remaining Frontend Catalog Products (28 Total)
-- Syncs Creator Blends (BL-CRT-101..103) and Catalog Spice Stories (BL-STR-015..025)
-- alongside the 14 core products from supabase/seed.sql, with 100g/250g/500g variants
-- and initial inventory (stock_qty = 60, min_stock_level = 10).
-- =============================================================================

-- 1. Ensure all frontend catalog categories exist
INSERT INTO public.categories (slug, name, sort_order) VALUES
  ('experimental-fusion', 'Experimental & Fusion', 6),
  ('everyday-cooking', 'Everyday Cooking', 7),
  ('seasonings', 'Seasonings', 8),
  ('spice-stories', 'Spice Stories', 9)
ON CONFLICT (slug) DO NOTHING;

-- 2. Insert missing purchasable Creator Blends & Catalog Entries (idempotent ON CONFLICT (sku))
INSERT INTO public.products (
  sku, name, kind, collections, unit, pack_sizes, heat, note, origin,
  primary_image_url, color, palette, base_price, mrp, wholesale_price,
  moq_kg, tier25_price, tier50_price, purchasable, bestseller, featured,
  trending, published, source_type, creator_name
) VALUES
  -- Creator Blends (initialCreatorBlends in src/data/catalog.js)
  (
    'BL-CRT-101', 'Malabar Tellicherry Roast', 'Regional & Traditional', '["Trending"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Medium',
    'Sun-dried Tellicherry peppercorn and roasted coriander coastal masala.',
    'Kochi, Kerala · Creator Formulation', '/products/fish fry masala.png',
    '#C83222', 'chili', 249, 295, 680, 5, 620, 570,
    TRUE, FALSE, TRUE, TRUE, TRUE, 'creator', 'Meera Nair'
  ),
  (
    'BL-CRT-102', 'Smoked Charcoal Tikka Rub', 'Experimental & Fusion', '["Newly Launched"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Hot',
    'Smoky red chilli, toasted cumin and crushed fenugreek for grills and tandoor.',
    'Pune, Maharashtra · Creator Formulation', '/products/red chilli masala.png',
    '#D45531', 'paprika', 229, 275, 640, 5, 585, 540,
    TRUE, FALSE, TRUE, FALSE, TRUE, 'creator', 'Arjun Deshmukh'
  ),
  (
    'BL-CRT-103', 'Weekday Golden Vegetable Dust', 'Everyday Cooking', '["Most Loved"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'Turmeric, cumin and sweet green cardamom for 15-minute roasted veggies.',
    'Chennai, Tamil Nadu · Creator Formulation', '/products/turmeric powder.png',
    '#D98218', 'saffron', 199, 239, 560, 5, 510, 470,
    TRUE, TRUE, FALSE, FALSE, TRUE, 'creator', 'Kavya Iyer'
  ),
  -- Catalog Editorial / Lookbook Showcase Entries (ids 15..25 in src/data/catalog.js)
  (
    'BL-STR-015', 'Spice Market Finds', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'A colourful look at traditional spice markets',
    'Blendsy Editorial Lookbook', '/products/image-1.jpg',
    '#D98218', 'saffron', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-016', 'Everyday Spice Bowls', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'A collection of everyday kitchen essentials',
    'Blendsy Editorial Lookbook', '/products/image-2.jpg',
    '#6E432C', 'cacao', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-017', 'Traditional Spice Bazaar', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Medium',
    'Explore the vibrant colours of a spice bazaar',
    'Blendsy Editorial Lookbook', '/products/image-4.jpg',
    '#8E293B', 'sumac', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-018', 'Pantry Jar Collection', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'Inspiration for a well-stocked spice shelf',
    'Blendsy Editorial Lookbook', '/products/image-5.jpg',
    '#35637A', 'juniper', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-019', 'Market Spice Selection', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Medium',
    'A selection of colourful ground spices',
    'Blendsy Editorial Lookbook', '/products/image-7.jpg',
    '#C83222', 'chili', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-020', 'Whole Spice Assortment', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'Whole spices in their natural unground form',
    'Blendsy Editorial Lookbook', '/products/image-9.jpg',
    '#4A6B53', 'cardamom', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-021', 'Freshly Toasted Flavours', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Medium',
    'A little inspiration from the dry-roasting process',
    'Blendsy Editorial Lookbook', '/products/image-10.jpg',
    '#D98218', 'saffron', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-022', 'The Spice Platter', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'A colourful assortment of aromatic spices',
    'Blendsy Editorial Lookbook', '/products/image-11.jpg',
    '#7E649E', 'lavender', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-023', 'Powdered Spice Palette', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Medium',
    'A vibrant palette of freshly ground spices',
    'Blendsy Editorial Lookbook', '/products/image-12.jpg',
    '#D45531', 'paprika', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-024', 'Spice Shop Discoveries', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'Discover more flavours for your kitchen',
    'Blendsy Editorial Lookbook', '/products/image-14.jpg',
    '#657D3A', 'matcha', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  ),
  (
    'BL-STR-025', 'Colourful Spice Collection', 'Spice Stories', '["Editorial"]'::jsonb,
    '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild',
    'The colours and character of whole spices',
    'Blendsy Editorial Lookbook', '/products/image-16.jpg',
    '#6F7D32', 'olive', 0, 0, 0, 5, NULL, NULL,
    FALSE, FALSE, FALSE, FALSE, TRUE, 'admin', ''
  )
ON CONFLICT (sku) DO NOTHING;

-- 3. Ensure 100 g, 250 g, and 500 g product_variants exist for every product
INSERT INTO public.product_variants (product_id, pack_label, weight_grams, sku_suffix, price, mrp, is_default)
SELECT
  p.id,
  v.pack_label,
  v.weight_grams,
  v.sku_suffix,
  ROUND(p.base_price * v.mult, 2),
  ROUND(COALESCE(p.mrp, p.base_price) * v.mult, 2),
  v.is_default
FROM public.products p
CROSS JOIN LATERAL (
  VALUES
    ('100 g', 100, '100G', 1.00::numeric, TRUE),
    ('250 g', 250, '250G', 2.35::numeric, FALSE),
    ('500 g', 500, '500G', 4.45::numeric, FALSE)
) AS v(pack_label, weight_grams, sku_suffix, mult, is_default)
ON CONFLICT (product_id, pack_label) DO NOTHING;

-- 4. Insert initial inventory rows (stock_qty = 60, min_stock_level = 10) for any product missing inventory
INSERT INTO public.inventory (product_id, variant_id, stock_qty, reserved_qty, min_stock_level)
SELECT p.id, NULL, 60, 0, 10
FROM public.products p
WHERE NOT EXISTS (
  SELECT 1 FROM public.inventory i WHERE i.product_id = p.id AND i.variant_id IS NULL
);

-- 5. Refresh available_stock on any pending product_sheet_outbox rows created above (so Sheets gets 60 immediately)
UPDATE public.product_sheet_outbox o
SET payload = jsonb_set(
  o.payload,
  '{available_stock}',
  to_jsonb(COALESCE((SELECT SUM(i.stock_qty - i.reserved_qty) FROM public.inventory i WHERE i.product_id = o.product_id), 0))
)
WHERE o.status = 'pending'
  AND COALESCE((o.payload ->> 'available_stock')::INT, 0) = 0;

NOTIFY pgrst, 'reload schema';
