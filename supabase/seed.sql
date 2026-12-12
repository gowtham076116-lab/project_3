-- =============================================================================
-- Blendsy Initial Domain Seed (Idempotent — Safe to re-run)
-- Note: Admin & Staff Auth accounts are provisioned via Supabase Auth + user_roles
-- (never hardcoded plaintext passwords in SQL migrations or source code).
-- =============================================================================

-- 1. Categories
INSERT INTO public.categories (slug, name, sort_order) VALUES
  ('ground-spices', 'Ground Spices', 1),
  ('signature-masalas', 'Signature Masalas', 2),
  ('south-indian-blends', 'South Indian Blends', 3),
  ('whole-spices', 'Whole Spices', 4),
  ('regional-traditional', 'Regional & Traditional', 5)
ON CONFLICT (slug) DO NOTHING;

-- 2. Default Staff Roles (5 roles matching 15-module x 5-action RBAC matrix)
INSERT INTO public.staff_roles (name, description, permissions) VALUES
  ('Operations Manager', 'Manages daily orders, fulfilment, inventory, production and reports without staff/settings admin access.',
   '{"dashboard":{"view":true},"orders":{"view":true,"create":true,"edit":true,"export":true},"products":{"view":true,"create":true,"edit":true},"blend_lab":{"view":true,"edit":true},"inventory":{"view":true,"edit":true},"raw_materials":{"view":true,"create":true,"edit":true},"customers":{"view":true},"sales":{"view":true,"export":true},"analytics":{"view":true},"reports":{"view":true,"export":true},"production":{"view":true,"create":true,"edit":true},"notifications":{"view":true,"edit":true}}'::jsonb),
  ('Order Fulfilment Executive', 'Processes D2C & B2B orders, updates shipping statuses, and views customer delivery details.',
   '{"orders":{"view":true,"edit":true},"customers":{"view":true},"notifications":{"view":true}}'::jsonb),
  ('Inventory & Raw Materials Specialist', 'Monitors spice stock levels, raw material batches, and quality certificates.',
   '{"products":{"view":true,"edit":true},"inventory":{"view":true,"create":true,"edit":true},"raw_materials":{"view":true,"create":true,"edit":true},"production":{"view":true,"edit":true}}'::jsonb),
  ('Blend Lab & Production Specialist', 'Reviews custom blends, manages recipes, and updates production & COA batches.',
   '{"blend_lab":{"view":true,"edit":true},"recipes":{"view":true,"create":true,"edit":true},"production":{"view":true,"create":true,"edit":true},"raw_materials":{"view":true}}'::jsonb),
  ('Customer Care & Support', 'Handles support tickets, customer inquiries, and order status lookups.',
   '{"orders":{"view":true},"customers":{"view":true,"edit":true},"notifications":{"view":true,"create":true,"edit":true}}'::jsonb)
ON CONFLICT (name) DO NOTHING;

-- 3. 14 Core Blendsy Products (Real Validated Prices)
INSERT INTO public.products (sku, name, kind, unit, pack_sizes, heat, note, origin, primary_image_url, color, palette, base_price, mrp, wholesale_price, moq_kg, tier25_price, tier50_price, bestseller, featured, published) VALUES
  ('BL-GRD-001', 'Cumin Powder', 'Ground Spices', '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild', 'Warm, earthy cumin for everyday cooking', 'Unjha, Gujarat', '/products/cumin powder.png', '#6E432C', 'cacao', 149, 175, 480, 5, 440, 405, TRUE, TRUE, TRUE),
  ('BL-SIG-002', 'Fish Fry Masala', 'Signature Masalas', '100 g', '["100 g","250 g"]'::jsonb, 'Medium', 'A bold coastal-style seasoning with balanced heat', 'Malabar & Mangalore Coast', '/products/fish fry masala.png', '#C83222', 'chili', 189, 220, 620, 5, 570, 525, TRUE, TRUE, TRUE),
  ('BL-SIG-003', 'Garam Masala', 'Signature Masalas', '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Medium', 'A fragrant finishing blend of warm aromatic spices', 'Idukki & North Indian Whole Lots', '/products/garam masala.png', '#8E293B', 'sumac', 219, 255, 620, 5, 570, 525, TRUE, TRUE, TRUE),
  ('BL-SIG-004', 'Mutton Masala', 'Signature Masalas', '100 g', '["100 g","250 g"]'::jsonb, 'Medium', 'Deep, warming notes crafted for rich slow-cooked gravies', 'Traditional Slow-Roast Ratio', '/products/mutton masala.png', '#6E432C', 'cacao', 199, 235, 620, 5, 570, 525, TRUE, FALSE, TRUE),
  ('BL-STH-005', 'Rasam Powder', 'South Indian Blends', '100 g', '["100 g","250 g"]'::jsonb, 'Medium', 'Peppery, aromatic and comforting for everyday rasam', 'Tamil Nadu Pantry Blend', '/products/rasam powder.png', '#D98218', 'saffron', 159, 185, 480, 5, 440, 405, TRUE, FALSE, TRUE),
  ('BL-GRD-006', 'Red Chilli Powder', 'Ground Spices', '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Hot', 'Vibrant natural colour and clean warming heat', 'Guntur & Byadgi, AP/KA', '/products/red chilli masala.png', '#D45531', 'paprika', 139, 165, 480, 10, 440, 405, TRUE, TRUE, TRUE),
  ('BL-GRD-007', 'Turmeric Powder', 'Ground Spices', '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Mild', 'Golden colour with deep, earthy aroma', 'Erode & Salem High-Curcumin', '/products/turmeric powder.png', '#D98218', 'saffron', 129, 155, 480, 10, 440, 405, TRUE, FALSE, TRUE),
  ('BL-STH-008', 'Vatha Kulambu Masala', 'South Indian Blends', '100 g', '["100 g","250 g"]'::jsonb, 'Hot', 'A traditional tangy, spicy blend for tamarind gravies', 'Chettinad Regional Blend', '/products/vatha kulambu.png', '#8E293B', 'sumac', 179, 210, 480, 5, 440, 405, FALSE, FALSE, TRUE),
  ('BL-WHL-009', 'Whole Red Chilli', 'Whole Spices', '100 g', '["100 g","250 g"]'::jsonb, 'Hot', 'Whole dried chillies for tempering, colour and heat', 'Guntur Sun-Dried Pods', '/products/red chilli masala.png', '#C83222', 'chili', 145, 170, 780, 10, 715, 660, FALSE, FALSE, TRUE),
  ('BL-WHL-010', 'Cinnamon Sticks', 'Whole Spices', '50 g', '["50 g","100 g"]'::jsonb, 'Mild', 'Sweet, woody bark for infusions, rice and garam masalas', 'Malabar & Ceylon Quills', '/products/cinamon.webp', '#6E432C', 'cacao', 165, 195, 780, 5, 715, 660, FALSE, FALSE, TRUE),
  ('BL-WHL-011', 'Cumin Seeds', 'Whole Spices', '100 g', '["100 g","250 g"]'::jsonb, 'Mild', 'Whole jeera seeds for fragrant tadka and roasting', 'Unjha Single-Origin', '/products/cumin.webp', '#6E432C', 'cacao', 139, 165, 620, 10, 570, 525, FALSE, FALSE, TRUE),
  ('BL-WHL-012', 'Green Cardamom', 'Whole Spices', '50 g', '["50 g","100 g"]'::jsonb, 'Mild', 'Bold 8mm aromatic pods from the Western Ghats', 'Idukki, Kerala', '/products/elachim-transparent-background_1085577-59732.jpg', '#3B6E4C', 'saffron', 249, 290, 1450, 5, 1340, 1250, TRUE, TRUE, TRUE),
  ('BL-WHL-013', 'Fenugreek Seeds', 'Whole Spices', '100 g', '["100 g","250 g"]'::jsonb, 'Mild', 'Golden methi seeds with warm maple-bitter complexity', 'Nagaur, Rajasthan', '/products/fenugreek.webp', '#D98218', 'saffron', 119, 145, 420, 10, 390, 360, FALSE, FALSE, TRUE),
  ('BL-WHL-014', 'Malabar Black Pepper', 'Whole Spices', '100 g', '["100 g","250 g","500 g"]'::jsonb, 'Hot', 'Tellicherry bold peppercorns with citrusy heat', 'Wayanad, Kerala', '/products/pepper.webp', '#2D2623', 'cacao', 229, 265, 890, 5, 820, 760, TRUE, TRUE, TRUE)
ON CONFLICT (sku) DO NOTHING;

-- Populate product_variants (100g / 250g / 500g with weight-scaled server prices)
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

-- Seed initial inventory rows (product-level pool)
INSERT INTO public.inventory (product_id, variant_id, stock_qty, reserved_qty, min_stock_level)
SELECT p.id, NULL, 60, 0, 10
FROM public.products p
WHERE NOT EXISTS (
  SELECT 1 FROM public.inventory i WHERE i.product_id = p.id AND i.variant_id IS NULL
);

-- 4. Active Offers
INSERT INTO public.offers (code, title, discount_type, discount_value, min_order_value, max_uses, active) VALUES
  ('BLENDSY10', 'Welcome 10% Off First Spice Box', 'percent', 10, 299, 5000, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 5. Subscription Plans
INSERT INTO public.subscription_plans (slug, name, duration_months, discount_percent, default_frequency, description, active) VALUES
  ('monthly', 'Monthly Fresh Refill', 1, 5, 'Every 30 days', 'Flexible monthly spice refill with 5% savings.', TRUE),
  ('quarterly', '3-Month Kitchen Plan', 3, 10, 'Every 30 days', 'Three consecutive fresh-milled cycles at 10% off.', TRUE),
  ('half-yearly', '6-Month Pantry Reserve', 6, 15, 'Every 30 days', 'Six months of scheduled stone-milled refills at 15% off.', TRUE),
  ('annual', '1-Year Harvest Club', 12, 20, 'Every 30 days', 'Best value annual spice subscription with 20% off.', TRUE)
ON CONFLICT (slug) DO NOTHING;

-- 6. Raw Ingredients
INSERT INTO public.ingredients (name, category, supplier, origin, grade, purchase_cost, available_qty, min_stock_level) VALUES
  ('Guntur Sannam S4 Chilli', 'Whole Spices', 'Guntur Farmers Guild', 'Guntur, Andhra Pradesh', 'Grade-A Stemless', 290, 120, 25),
  ('Erode High-Curcumin Turmeric', 'Roots & Rhizomes', 'Salem Agro Collective', 'Erode, Tamil Nadu', 'Curcumin > 4.5%', 210, 150, 30),
  ('Unjha Bold Cumin Seed', 'Seeds', 'Unjha Mandi Direct', 'Unjha, Gujarat', '99.5% Machine Clean', 360, 95, 20),
  ('Tellicherry TGSEB Pepper', 'Whole Spices', 'Wayanad Growers Co-op', 'Wayanad, Kerala', 'TGSEB Bold', 640, 70, 15),
  ('Idukki Green Cardamom 8mm', 'Aromatics', 'Cardamom Hills Estate', 'Idukki, Kerala', '8mm Bold Green', 1850, 35, 10)
ON CONFLICT (name) DO NOTHING;

-- 7. Default Store Settings
INSERT INTO public.store_settings (key, value, updated_by) VALUES
  ('general', '{"storeName":"Blendsy","supportEmail":"support@blendsy.in","gstRate":5,"freeDeliveryThreshold":999,"expressFee":99,"standardFee":49}'::jsonb, 'system'),
  ('notifications', '{"lowStockAlert":true,"newB2bAlert":true,"newOrderAlert":true}'::jsonb, 'system')
ON CONFLICT (key) DO NOTHING;
