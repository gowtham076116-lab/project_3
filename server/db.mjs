import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.mjs';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'server', 'uploads');
const DB_PATH = path.join(DATA_DIR, 'blendsy.db');

export function initDatabase() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  // Safe pre-migration backup for Phase 4 schema additions
  const backupPath = path.join(DATA_DIR, 'blendsy.backup.phase4.db');
  if (fs.existsSync(DB_PATH) && !fs.existsSync(backupPath)) {
    fs.copyFileSync(DB_PATH, backupPath);
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin',
      active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      admin_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      collections_json TEXT DEFAULT '[]',
      unit TEXT NOT NULL DEFAULT '100 g',
      pack_sizes_json TEXT DEFAULT '["100 g","250 g"]',
      heat TEXT NOT NULL DEFAULT 'Medium',
      note TEXT DEFAULT '',
      description TEXT DEFAULT '',
      origin TEXT DEFAULT '',
      grade TEXT DEFAULT 'Grade-1 Commercial',
      variety TEXT DEFAULT '',
      processing_type TEXT DEFAULT 'Small-batch stone milled',
      mesh_size TEXT DEFAULT '40-60 mesh',
      moisture_spec TEXT DEFAULT '<= 8.5%',
      storage_info TEXT DEFAULT 'Store in a cool, dry airtight jar away from sunlight',
      image TEXT DEFAULT '',
      gallery_json TEXT DEFAULT '[]',
      color TEXT DEFAULT '#6E432C',
      palette TEXT DEFAULT 'cacao',
      price REAL NOT NULL,
      mrp REAL,
      discount_price REAL,
      wholesale_price REAL NOT NULL DEFAULT 480,
      moq_kg INTEGER NOT NULL DEFAULT 5,
      tier25_price REAL,
      tier50_price REAL,
      stock_qty INTEGER NOT NULL DEFAULT 50,
      min_stock_level INTEGER NOT NULL DEFAULT 10,
      purchasable INTEGER NOT NULL DEFAULT 1,
      bestseller INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      image TEXT DEFAULT '',
      supplier TEXT DEFAULT 'Malabar Spice Growers Collective',
      purchase_cost REAL NOT NULL DEFAULT 320,
      available_qty REAL NOT NULL DEFAULT 40,
      unit TEXT NOT NULL DEFAULT 'kg',
      min_stock_level REAL NOT NULL DEFAULT 10,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_code TEXT NOT NULL UNIQUE,
      lot_number TEXT NOT NULL,
      product_id INTEGER,
      ingredient_id INTEGER,
      product_name TEXT NOT NULL,
      supplier TEXT DEFAULT '',
      origin TEXT DEFAULT '',
      grade TEXT DEFAULT 'Grade-A',
      received_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      qty_received REAL NOT NULL DEFAULT 0,
      qty_remaining REAL NOT NULL DEFAULT 0,
      quality_status TEXT NOT NULL DEFAULT 'Approved',
      moisture_result TEXT DEFAULT '7.2% (Spec <= 9%)',
      volatile_oil TEXT DEFAULT '2.8% v/w',
      aflatoxin TEXT DEFAULT 'Not Detected (< 2 ppb)',
      micro_status TEXT DEFAULT 'PASS · ISO 22000 Lab',
      coa_url TEXT DEFAULT '',
      coa_filename TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ingredient_id INTEGER,
      product_id INTEGER,
      batch_id INTEGER,
      item_name TEXT NOT NULL,
      movement_type TEXT NOT NULL,
      qty_delta REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'kg',
      note TEXT DEFAULT '',
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      city TEXT DEFAULT '',
      pin TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL DEFAULT 'D2C',
      customer_id TEXT,
      customer_name TEXT NOT NULL,
      customer_email TEXT DEFAULT '',
      customer_phone TEXT DEFAULT '',
      delivery_json TEXT DEFAULT '{}',
      delivery_option TEXT DEFAULT 'standard',
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      gst_tax REAL NOT NULL DEFAULT 0,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      coupon_code TEXT DEFAULT '',
      payment_method TEXT DEFAULT 'UPI',
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      fulfilment_status TEXT NOT NULL DEFAULT 'Pending',
      tracking_step INTEGER NOT NULL DEFAULT 0,
      courier TEXT DEFAULT '',
      awb_number TEXT DEFAULT '',
      estimated_delivery TEXT DEFAULT '',
      internal_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER,
      name TEXT NOT NULL,
      unit TEXT DEFAULT '100 g',
      qty INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      custom_blend_json TEXT
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT DEFAULT '',
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments_refunds (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      customer_name TEXT DEFAULT '',
      amount REAL NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      refund_status TEXT DEFAULT 'None',
      refund_reason TEXT DEFAULT '',
      refund_amount REAL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS b2b_businesses (
      id TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      business_type TEXT DEFAULT 'HoReCa / Foodservice',
      contact_name TEXT DEFAULT '',
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      gstin TEXT DEFAULT '',
      fssai TEXT DEFAULT '',
      address TEXT DEFAULT '',
      kyc_status TEXT NOT NULL DEFAULT 'pending',
      kyc_notes TEXT DEFAULT '',
      docs_json TEXT DEFAULT '[]',
      account_status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS b2b_requests (
      id TEXT PRIMARY KEY,
      request_type TEXT NOT NULL,
      business_name TEXT DEFAULT '',
      contact_email TEXT DEFAULT '',
      title TEXT NOT NULL,
      payload_json TEXT DEFAULT '{}',
      quoted_rate REAL,
      counter_rate REAL,
      status TEXT NOT NULL DEFAULT 'Pending',
      admin_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creators (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      email TEXT DEFAULT '',
      avatar TEXT DEFAULT '/products/image-10.jpg',
      speciality TEXT DEFAULT '',
      location TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      social_links TEXT DEFAULT '',
      commission_rate REAL NOT NULL DEFAULT 10,
      approval_status TEXT NOT NULL DEFAULT 'pending',
      rejection_reason TEXT DEFAULT '',
      total_earnings REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_blends (
      id TEXT PRIMARY KEY,
      blend_name TEXT NOT NULL,
      owner_type TEXT NOT NULL DEFAULT 'customer',
      owner_name TEXT DEFAULT 'Customer',
      package_name TEXT DEFAULT 'Signature Glass Jar',
      total_grams INTEGER NOT NULL DEFAULT 100,
      price REAL NOT NULL DEFAULT 199,
      composition_json TEXT DEFAULT '[]',
      approval_status TEXT NOT NULL DEFAULT 'submitted',
      production_status TEXT NOT NULL DEFAULT 'Queued',
      batch_id TEXT DEFAULT '',
      order_id TEXT DEFAULT '',
      admin_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id TEXT PRIMARY KEY,
      author_name TEXT NOT NULL,
      author_handle TEXT NOT NULL,
      category TEXT DEFAULT 'Recipes',
      caption TEXT NOT NULL,
      image TEXT DEFAULT '',
      likes INTEGER NOT NULL DEFAULT 0,
      reported INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_reviews (
      id TEXT PRIMARY KEY,
      product_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      verified_purchase INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_reply TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      discount_type TEXT NOT NULL DEFAULT 'percent',
      discount_value REAL NOT NULL,
      min_order_value REAL NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 1000,
      used_count INTEGER NOT NULL DEFAULT 0,
      starts_at TEXT DEFAULT '',
      ends_at TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL DEFAULT 'D2C',
      name TEXT DEFAULT '',
      email TEXT NOT NULL,
      category TEXT DEFAULT 'General',
      priority TEXT DEFAULT 'Standard (24h)',
      subject TEXT NOT NULL,
      reference_id TEXT DEFAULT '',
      message TEXT NOT NULL,
      assigned_admin TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New',
      replies_json TEXT DEFAULT '[]',
      internal_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portal TEXT NOT NULL DEFAULT 'D2C',
      placement TEXT NOT NULL DEFAULT 'd2c_hero',
      title TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      cta_text TEXT DEFAULT 'Explore Now',
      cta_target TEXT DEFAULT 'Explore',
      desktop_image TEXT DEFAULT '',
      mobile_image TEXT DEFAULT '',
      bg_color TEXT DEFAULT '#29201D',
      text_align TEXT DEFAULT 'left',
      image_position TEXT DEFAULT 'center',
      alt_text TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      priority INTEGER NOT NULL DEFAULT 10,
      starts_at TEXT DEFAULT '',
      ends_at TEXT DEFAULT '',
      updated_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchandising_collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      collection_type TEXT NOT NULL DEFAULT 'trending_week',
      portal TEXT NOT NULL DEFAULT 'D2C',
      subtitle TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      priority INTEGER NOT NULL DEFAULT 10,
      starts_at TEXT DEFAULT '',
      ends_at TEXT DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      updated_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      portal TEXT NOT NULL DEFAULT 'D2C',
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      product_id INTEGER,
      revenue REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      report_type TEXT NOT NULL,
      filters_json TEXT NOT NULL DEFAULT '{}',
      schedule_cadence TEXT DEFAULT 'none',
      last_run_at TEXT,
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_by TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL DEFAULT 'customer',
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      city TEXT DEFAULT '',
      pin TEXT DEFAULT '',
      business_id TEXT DEFAULT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_state (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      cart_json TEXT NOT NULL DEFAULT '[]',
      wishlist_json TEXT NOT NULL DEFAULT '[]',
      pantry_json TEXT NOT NULL DEFAULT '[]',
      blends_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      event_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      payload_json TEXT DEFAULT '{}',
      delivery_status TEXT NOT NULL DEFAULT 'logged_fallback',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_intents (
      id TEXT PRIMARY KEY,
      order_id TEXT,
      user_id TEXT,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      provider TEXT NOT NULL DEFAULT 'sandbox',
      status TEXT NOT NULL DEFAULT 'created',
      idempotency_key TEXT UNIQUE,
      signature_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT DEFAULT 'system',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      email TEXT NOT NULL,
      employee_id TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'success',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assigned_to_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      department TEXT DEFAULT 'Operations',
      priority TEXT DEFAULT 'Medium',
      status TEXT NOT NULL DEFAULT 'Pending',
      due_date TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      duration_months INTEGER NOT NULL DEFAULT 1,
      discount_percent REAL NOT NULL DEFAULT 5,
      default_frequency TEXT NOT NULL DEFAULT 'Every 30 days',
      description TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_name TEXT DEFAULT '',
      product_id INTEGER,
      product_name TEXT NOT NULL,
      product_image TEXT DEFAULT '',
      plan_id INTEGER REFERENCES subscription_plans(id),
      plan_name TEXT NOT NULL,
      duration_months INTEGER NOT NULL DEFAULT 1,
      frequency TEXT NOT NULL DEFAULT 'Every 30 days',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 0,
      cycle_total REAL NOT NULL DEFAULT 0,
      delivery_address_json TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'Active',
      consent_given INTEGER NOT NULL DEFAULT 0,
      consent_timestamp TEXT DEFAULT '',
      payment_provider TEXT NOT NULL DEFAULT 'pay_per_cycle',
      payment_mandate_status TEXT NOT NULL DEFAULT 'pending_provider_setup',
      next_billing_date TEXT NOT NULL,
      next_delivery_date TEXT NOT NULL,
      reminder_enabled INTEGER NOT NULL DEFAULT 1,
      skip_next INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subscription_id TEXT NOT NULL REFERENCES customer_subscriptions(id) ON DELETE CASCADE,
      order_id TEXT DEFAULT '',
      scheduled_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled',
      amount REAL NOT NULL DEFAULT 0,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_product_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id TEXT NOT NULL,
      creator_user_id TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      creator_email TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft',
      original_json TEXT DEFAULT '{}',
      revised_json TEXT DEFAULT '{}',
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      category TEXT DEFAULT 'Regional & Traditional',
      ingredients_json TEXT DEFAULT '[]',
      images_json TEXT DEFAULT '[]',
      video_url TEXT DEFAULT '',
      variants_json TEXT DEFAULT '[]',
      suggested_price REAL NOT NULL DEFAULT 0,
      approved_price REAL,
      benefits_json TEXT DEFAULT '[]',
      recipe_suggestions_json TEXT DEFAULT '[]',
      usp TEXT DEFAULT '',
      creator_notes TEXT DEFAULT '',
      admin_feedback TEXT DEFAULT '',
      rejection_reason TEXT DEFAULT '',
      published_product_id INTEGER,
      reviewed_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_approval_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER NOT NULL REFERENCES creator_product_submissions(id) ON DELETE CASCADE,
      from_status TEXT DEFAULT '',
      to_status TEXT NOT NULL,
      actor_type TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      comment TEXT DEFAULT '',
      snapshot_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id TEXT NOT NULL,
      product_id INTEGER,
      submission_id INTEGER,
      visitor_id TEXT DEFAULT '',
      user_id TEXT DEFAULT '',
      event_type TEXT NOT NULL,
      revenue REAL NOT NULL DEFAULT 0,
      order_id TEXT DEFAULT '',
      meta_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_commissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      product_id INTEGER,
      product_name TEXT DEFAULT '',
      gross_amount REAL NOT NULL DEFAULT 0,
      commission_rate REAL NOT NULL DEFAULT 0.15,
      commission_amount REAL NOT NULL DEFAULT 0,
      payout_status TEXT NOT NULL DEFAULT 'Pending',
      paid_at TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS editorial_stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'Spice Stories',
      title TEXT NOT NULL,
      intro TEXT DEFAULT '',
      content TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      gallery_json TEXT DEFAULT '[]',
      video_url TEXT DEFAULT '',
      featured_ingredients_json TEXT DEFAULT '[]',
      related_recipes_json TEXT DEFAULT '[]',
      related_product_ids_json TEXT DEFAULT '[]',
      collection_cta TEXT DEFAULT 'Shop This Collection',
      status TEXT NOT NULL DEFAULT 'published',
      scheduled_at TEXT DEFAULT '',
      published_at TEXT DEFAULT '',
      author TEXT DEFAULT 'Blendsy Editorial',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      product_ids_json TEXT DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id TEXT NOT NULL,
      title TEXT NOT NULL,
      campaign_type TEXT DEFAULT 'Seasonal Drop',
      discount_code TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      starts_at TEXT DEFAULT '',
      ends_at TEXT DEFAULT '',
      clicks INTEGER NOT NULL DEFAULT 0,
      conversions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_banner_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      banner_id INTEGER NOT NULL REFERENCES content_banners(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL DEFAULT 1,
      snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'live',
      saved_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL
    );
  `);

  runColumnMigrations(db);
  seedInitialData(db);
  return db;
}

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

function runColumnMigrations(db) {
  ensureColumn(db, 'products', 'subcategory', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'trending', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'products', 'd2c_exclusive', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'products', 'b2b_highlight', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'products', 'source_type', "TEXT NOT NULL DEFAULT 'admin'");
  ensureColumn(db, 'products', 'creator_id', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'creator_name', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'submission_id', 'INTEGER');
  ensureColumn(db, 'products', 'video_url', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'benefits_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'products', 'recipes_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'products', 'usp', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'archived', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'creators', 'user_id', "TEXT DEFAULT ''");
  ensureColumn(db, 'creators', 'verified_email', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'creators', 'invitation_status', "TEXT NOT NULL DEFAULT 'not_sent'");
  ensureColumn(db, 'creators', 'invite_token_hash', "TEXT DEFAULT ''");
  ensureColumn(db, 'creators', 'invited_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'creators', 'account_status', "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn(db, 'creators', 'last_login_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'creators', 'admin_notes', "TEXT DEFAULT ''");
  ensureColumn(db, 'content_banners', 'video_url', "TEXT DEFAULT ''");
  ensureColumn(db, 'content_banners', 'device_target', "TEXT NOT NULL DEFAULT 'all'");
  ensureColumn(db, 'content_banners', 'published_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'content_banners', 'published_by', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'promo_starts_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'promo_ends_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'seo_title', "TEXT DEFAULT ''");
  ensureColumn(db, 'products', 'seo_description', "TEXT DEFAULT ''");

  ensureColumn(db, 'ingredients', 'origin', "TEXT DEFAULT 'Kerala & Malabar, India'");
  ensureColumn(db, 'ingredients', 'grade', "TEXT DEFAULT 'Grade-A Export'");
  ensureColumn(db, 'ingredients', 'moisture_spec', "TEXT DEFAULT '<= 9.0%'");
  ensureColumn(db, 'ingredients', 'notes', "TEXT DEFAULT ''");

  ensureColumn(db, 'b2b_businesses', 'pricing_tier', "TEXT DEFAULT 'Standard Wholesale'");
  ensureColumn(db, 'b2b_businesses', 'rejection_reason', "TEXT DEFAULT ''");
  ensureColumn(db, 'b2b_businesses', 'internal_notes', "TEXT DEFAULT ''");

  ensureColumn(db, 'b2b_requests', 'pipeline_stage', "TEXT DEFAULT 'New enquiry'");
  ensureColumn(db, 'b2b_requests', 'negotiation_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'b2b_requests', 'quoted_amount', 'REAL DEFAULT 0');
  ensureColumn(db, 'b2b_requests', 'valid_until', "TEXT DEFAULT ''");
  ensureColumn(db, 'b2b_requests', 'tax_rate', 'REAL DEFAULT 5');
  ensureColumn(db, 'b2b_requests', 'shipping_destination', "TEXT DEFAULT ''");
  ensureColumn(db, 'b2b_requests', 'business_id', "TEXT DEFAULT ''");
  ensureColumn(db, 'b2b_requests', 'user_id', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'idempotency_key', "TEXT DEFAULT ''");

  ensureColumn(db, 'admin_users', 'employee_id', "TEXT DEFAULT ''");
  ensureColumn(db, 'admin_users', 'phone', "TEXT DEFAULT ''");
  ensureColumn(db, 'admin_users', 'avatar', "TEXT DEFAULT ''");
  ensureColumn(db, 'admin_users', 'department', "TEXT DEFAULT 'Executive'");
  ensureColumn(db, 'admin_users', 'designation', "TEXT DEFAULT 'Administrator'");
  ensureColumn(db, 'admin_users', 'joining_date', "TEXT DEFAULT ''");
  ensureColumn(db, 'admin_users', 'role_id', 'INTEGER DEFAULT NULL');
  ensureColumn(db, 'admin_users', 'permissions_json', "TEXT DEFAULT '{}'");
  ensureColumn(db, 'admin_users', 'is_staff', 'INTEGER NOT NULL DEFAULT 0');
}

function seedInitialData(db) {
  const now = new Date().toISOString();

  // 1. Seed default super-admin from environment variables (no public admin registration)
  const adminCount = db.prepare('SELECT COUNT(*) as c FROM admin_users').get().c;
  if (adminCount === 0) {
    const email = (process.env.BLENDSY_ADMIN_EMAIL || 'connect.blendsy@gmail.com').trim().toLowerCase();
    const password = process.env.BLENDSY_ADMIN_PASSWORD || 'BlendsyAdmin@2026';
    db.prepare(
      'INSERT INTO admin_users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)'
    ).run('Blendsy Super Admin', email, hashPassword(password), 'super_admin', now);
  }

  // 2. Seed all 14 standard Blendsy SKUs with validated real initial prices (fixes audit null-price blocker)
  const prodCount = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
  if (prodCount === 0) {
    const initialProducts = [
      { id: 1, sku: 'BL-GRD-001', name: 'Cumin Powder', kind: 'Ground Spices', unit: '100 g', packSizes: ['100 g', '250 g', '500 g'], heat: 'Mild', note: 'Warm, earthy cumin for everyday cooking', origin: 'Unjha, Gujarat', image: '/products/cumin powder.png', color: '#6E432C', palette: 'cacao', bestseller: 1, featured: 1, price: 149, mrp: 175, wholesale: 480, moq: 5, stock: 64 },
      { id: 2, sku: 'BL-SIG-002', name: 'Fish Fry Masala', kind: 'Signature Masalas', collections: ['Seasonings'], unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Medium', note: 'A bold coastal-style seasoning with balanced heat', origin: 'Malabar & Mangalore Coast', image: '/products/fish fry masala.png', color: '#C83222', palette: 'chili', bestseller: 1, featured: 1, price: 189, mrp: 220, wholesale: 620, moq: 5, stock: 48 },
      { id: 3, sku: 'BL-SIG-003', name: 'Garam Masala', kind: 'Signature Masalas', unit: '100 g', packSizes: ['100 g', '250 g', '500 g'], heat: 'Medium', note: 'A fragrant finishing blend of warm aromatic spices', origin: 'Idukki & North Indian Whole Lots', image: '/products/garam masala.png', color: '#8E293B', palette: 'sumac', bestseller: 1, featured: 1, price: 219, mrp: 255, wholesale: 620, moq: 5, stock: 55 },
      { id: 4, sku: 'BL-SIG-004', name: 'Mutton Masala', kind: 'Signature Masalas', unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Medium', note: 'Deep, warming notes crafted for rich slow-cooked gravies', origin: 'Traditional Slow-Roast Ratio', image: '/products/mutton masala.png', color: '#6E432C', palette: 'cacao', bestseller: 1, featured: 0, price: 199, mrp: 235, wholesale: 620, moq: 5, stock: 32 },
      { id: 5, sku: 'BL-STH-005', name: 'Rasam Powder', kind: 'South Indian Blends', unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Medium', note: 'Peppery, aromatic and comforting for everyday rasam', origin: 'Tamil Nadu Pantry Blend', image: '/products/rasam powder.png', color: '#D98218', palette: 'saffron', bestseller: 1, featured: 0, price: 159, mrp: 185, wholesale: 480, moq: 5, stock: 41 },
      { id: 6, sku: 'BL-GRD-006', name: 'Red Chilli Powder', kind: 'Ground Spices', unit: '100 g', packSizes: ['100 g', '250 g', '500 g'], heat: 'Hot', note: 'Vibrant natural colour and clean warming heat', origin: 'Guntur & Byadgi, AP/KA', image: '/products/red chilli masala.png', color: '#D45531', palette: 'paprika', bestseller: 1, featured: 1, price: 139, mrp: 165, wholesale: 480, moq: 10, stock: 72 },
      { id: 7, sku: 'BL-GRD-007', name: 'Turmeric Powder', kind: 'Ground Spices', unit: '100 g', packSizes: ['100 g', '250 g', '500 g'], heat: 'Mild', note: 'Golden colour with deep, earthy aroma', origin: 'Erode & Salem High-Curcumin', image: '/products/turmeric powder.png', color: '#D98218', palette: 'saffron', bestseller: 1, featured: 0, price: 129, mrp: 155, wholesale: 480, moq: 10, stock: 80 },
      { id: 8, sku: 'BL-STH-008', name: 'Vatha Kulambu Masala', kind: 'South Indian Blends', unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Hot', note: 'A traditional tangy, spicy blend for tamarind gravies', origin: 'Chettinad Regional Blend', image: '/products/vatha kulambu.png', color: '#8E293B', palette: 'sumac', bestseller: 0, featured: 0, price: 179, mrp: 210, wholesale: 480, moq: 5, stock: 26 },
      { id: 9, sku: 'BL-WHL-009', name: 'Whole Red Chilli', kind: 'Whole Spices', unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Hot', note: 'Whole dried chillies for tempering, colour and heat', origin: 'Guntur Sun-Dried Pods', image: '/products/red chilli masala.png', color: '#C83222', palette: 'chili', bestseller: 0, featured: 0, price: 145, mrp: 170, wholesale: 780, moq: 10, stock: 34 },
      { id: 10, sku: 'BL-WHL-010', name: 'Cinnamon Sticks', kind: 'Whole Spices', collections: ['Seasonings'], unit: '50 g', packSizes: ['50 g', '100 g'], heat: 'Mild', note: 'Sweet, woody bark for infusions, rice and garam masalas', origin: 'Malabar & Ceylon Quills', image: '/products/cinamon.webp', color: '#6E432C', palette: 'cacao', bestseller: 0, featured: 0, price: 165, mrp: 195, wholesale: 780, moq: 5, stock: 22 },
      { id: 11, sku: 'BL-WHL-011', name: 'Cumin Seeds', kind: 'Whole Spices', unit: '100 g', packSizes: ['100 g', '250 g', '500 g'], heat: 'Mild', note: 'Toasty seeds for tempering and custom spice blends', origin: 'Unjha 99.5% Sortex', image: '/products/cumin.webp', color: '#6F7D32', palette: 'olive', bestseller: 0, featured: 0, price: 135, mrp: 160, wholesale: 780, moq: 10, stock: 58 },
      { id: 12, sku: 'BL-WHL-012', name: 'Green Cardamom', kind: 'Whole Spices', unit: '50 g', packSizes: ['50 g', '100 g'], heat: 'Mild', note: 'Floral green pods with a sweet, uplifting aroma', origin: 'Idukki 8mm Bold Pods', image: '/products/elachim-transparent-background_1085577-59732.jpg', color: '#4A6B53', palette: 'cardamom', bestseller: 1, featured: 1, price: 249, mrp: 295, wholesale: 780, moq: 2, stock: 9 },
      { id: 13, sku: 'BL-WHL-013', name: 'Fenugreek Seeds', kind: 'Whole Spices', collections: ['Seasonings'], unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Mild', note: 'Distinctive nutty, slightly bitter notes for tempering', origin: 'Rajasthan Golden Methi', image: '/products/fenugreek.webp', color: '#D99B38', palette: 'saffron', bestseller: 0, featured: 0, price: 99, mrp: 120, wholesale: 780, moq: 10, stock: 45 },
      { id: 14, sku: 'BL-WHL-014', name: 'Black Peppercorns', kind: 'Whole Spices', collections: ['Seasonings'], unit: '100 g', packSizes: ['100 g', '250 g'], heat: 'Hot', note: 'Bold peppery warmth for grinding fresh in any kitchen', origin: 'Wayanad Tellicherry Garbled', image: '/products/pepper.webp', color: '#1C1D1A', palette: 'matcha', bestseller: 0, featured: 0, price: 229, mrp: 265, wholesale: 780, moq: 5, stock: 7 },
    ];
    const stmt = db.prepare(`
      INSERT INTO products (
        id, sku, name, kind, collections_json, unit, pack_sizes_json, heat, note, description,
        origin, image, color, palette, price, mrp, wholesale_price, moq_kg, tier25_price, tier50_price,
        stock_qty, min_stock_level, purchasable, bestseller, featured, published, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, 1, ?, ?, 1, ?, ?)
    `);
    for (const p of initialProducts) {
      stmt.run(
        p.id, p.sku, p.name, p.kind, JSON.stringify(p.collections || []), p.unit, JSON.stringify(p.packSizes),
        p.heat, p.note, p.note, p.origin, p.image, p.color, p.palette, p.price, p.mrp, p.wholesale, p.moq,
        Math.round(p.wholesale * 0.92), Math.round(p.wholesale * 0.85), p.stock, p.bestseller, p.featured, now, now
      );
    }
  }

  // 3. Seed raw ingredients
  const ingCount = db.prepare('SELECT COUNT(*) as c FROM ingredients').get().c;
  if (ingCount === 0) {
    const ings = [
      ['Tellicherry Black Peppercorns', 'Whole Spices', '/products/pepper.webp', 'Malabar Spice Growers Collective', 620, 8, 'kg', 12],
      ['Unjha Cumin Seeds (99.5%)', 'Whole Spices', '/products/cumin.webp', 'Gujarat Spice Exchange', 340, 42, 'kg', 15],
      ['Idukki Green Cardamom (8mm)', 'Whole Spices', '/products/elachim-transparent-background_1085577-59732.jpg', 'Malabar Spice Growers Collective', 1850, 6, 'kg', 10],
      ['Byadgi Whole Red Chilli', 'Pods & Chillies', '/products/red chilli masala.png', 'Guntur Sun-Dried Chilli Exchange', 390, 55, 'kg', 20],
      ['Erode High-Curcumin Turmeric', 'Roots & Powders', '/products/turmeric powder.png', 'Erode Turmeric Growers', 210, 68, 'kg', 20],
    ];
    const stmt = db.prepare(
      'INSERT INTO ingredients (name, category, image, supplier, purchase_cost, available_qty, unit, min_stock_level, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
    );
    for (const row of ings) stmt.run(...row, now);
  }

  // 4. Seed Quality & Traceability Batches
  const batchCount = db.prepare('SELECT COUNT(*) as c FROM inventory_batches').get().c;
  if (batchCount === 0) {
    const batches = [
      ['BL-LOT-2611-GM01', 'LOT-2611-A', 3, null, 'Garam Masala', 'Malabar Spice Growers Collective', 'Idukki & Unjha Lots', 'Grade-A', '2026-11-18', '2027-11-18', 120, 85, 'Approved', '7.4% (Spec <= 9%)', '2.8% v/w', 'Not Detected (< 2 ppb)', 'PASS · ISO 22000 Lab'],
      ['BL-LOT-2611-CM04', 'LOT-2611-B', 1, 2, 'Cumin Powder', 'Gujarat Spice Exchange', 'Unjha, Gujarat (99.5% Sortex)', 'Grade-A', '2026-11-20', '2027-11-20', 150, 110, 'Approved', '6.8% (Spec <= 9%)', '3.1% v/w', 'Not Detected (< 2 ppb)', 'PASS · FSSAI NABL Lab'],
      ['BL-LOT-2611-RC09', 'LOT-2611-C', 6, 4, 'Red Chilli Powder', 'Guntur Sun-Dried Chilli Exchange', 'Guntur & Byadgi, AP/KA', 'ASTA 118', '2026-11-22', '2027-11-22', 200, 145, 'Approved', '8.1% (Spec <= 10%)', 'ASTA Colour 118', 'Not Detected (< 4 ppb)', 'PASS · Steam Sterilized'],
    ];
    const stmt = db.prepare(`
      INSERT INTO inventory_batches (
        batch_code, lot_number, product_id, ingredient_id, product_name, supplier, origin, grade,
        received_date, expiry_date, qty_received, qty_remaining, quality_status,
        moisture_result, volatile_oil, aflatoxin, micro_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const b of batches) stmt.run(...b, now);
  }

  // 5. Seed initial active Offer (`BLENDSY10`)
  const offerCount = db.prepare('SELECT COUNT(*) as c FROM offers').get().c;
  if (offerCount === 0) {
    db.prepare(
      'INSERT INTO offers (code, title, discount_type, discount_value, min_order_value, max_uses, used_count, starts_at, ends_at, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 1, ?)'
    ).run('BLENDSY10', '10% Off First & Repeat Orders', 'percent', 10, 0, 5000, '2026-01-01', '2027-12-31', now);
  }

  // 6. Seed initial Creators
  const crCount = db.prepare('SELECT COUNT(*) as c FROM creators').get().c;
  if (crCount === 0) {
    const creators = [
      ['creator-meera', 'Meera Nair', '@meera.malabar', 'meera@blendsy.example', '/products/image-10.jpg', 'Malabar & Coastal Masalas', 'Kochi, Kerala', 'Third-generation coastal cook crafting slow-roasted seafood & curry blends.', 12, 'approved'],
      ['creator-arjun', 'Arjun Deshmukh', '@arjun.roast', 'arjun@blendsy.example', '/products/image-19.jpg', 'Smoked & Stone-Ground Blends', 'Pune, Maharashtra', 'Small-batch stone-ground goda masala and smoky dry rubs.', 10, 'approved'],
      ['creator-kavya', 'Kavya Iyer', '@kavya.pantry', 'kavya@blendsy.example', '/products/image-11.jpg', 'South Indian Everyday Blends', 'Chennai, Tamil Nadu', 'Aromatic weekday rasam, sambar, and podi formulations.', 10, 'pending'],
    ];
    const stmt = db.prepare(
      'INSERT INTO creators (id, name, handle, email, avatar, speciality, location, bio, commission_rate, approval_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const c of creators) stmt.run(...c, now);
  }

  // 7. Seed initial B2B Business Account (pending KYC for admin workflow)
  const b2bCount = db.prepare('SELECT COUNT(*) as c FROM b2b_businesses').get().c;
  if (b2bCount === 0) {
    db.prepare(`
      INSERT INTO b2b_businesses (id, company_name, business_type, contact_name, email, phone, gstin, fssai, address, kyc_status, docs_json, account_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      'BIZ-1001',
      'SpiceRoute Cloud Kitchens Pvt Ltd',
      'HoReCa / Cloud Kitchen',
      'Rohan Kulkarni',
      'procurement@spiceroute.example',
      '9845012345',
      '29AABCS1429B1Z5',
      '11224334000912',
      'Indiranagar, Bengaluru 560038',
      'pending',
      JSON.stringify([{ type: 'GST Certificate', fileName: 'spiceroute-gst.pdf' }, { type: 'FSSAI License', fileName: 'spiceroute-fssai.pdf' }]),
      now,
      now
    );
  }

  // 8. Seed initial Content Studio banners (D2C, B2B & Shared Announcement)
  const bannerCount = db.prepare('SELECT COUNT(*) as c FROM content_banners').get().c;
  if (bannerCount === 0) {
    const bStmt = db.prepare(`
      INSERT INTO content_banners (
        portal, placement, title, subtitle, cta_text, cta_target,
        desktop_image, mobile_image, bg_color, text_align, image_position, alt_text,
        status, priority, starts_at, ends_at, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    bStmt.run(
      'SHARED', 'shared_announcement',
      'Fresh Harvest Lots Live — Use BLENDSY10 for 10% off D2C orders · Free Pan-India B2B Samples',
      'Stone-milled in small batches with traceable COA certificates.',
      'Explore Fresh Lots', 'Explore',
      '', '', '#29201D', 'center', 'center', 'Blendsy fresh harvest announcement',
      'live', 1, '2026-01-01', '2027-12-31', 'system', now, now
    );
    bStmt.run(
      'D2C', 'd2c_promo_strip',
      'Single-Origin Malabar & Guntur Harvest — Small-Batch Stone Milled',
      'Crafted fresh every week. Build your custom masala in the 3D Blend Lab or shop signature jars.',
      'Open Blend Lab', 'Blend Lab',
      '/products/garam masala.png', '/products/garam masala.png', '#B64B35', 'left', 'center',
      'Blendsy signature garam masala campaign',
      'live', 1, '2026-01-01', '2027-12-31', 'system', now, now
    );
    bStmt.run(
      'B2B', 'b2b_hero',
      'Your business, better seasoned.',
      'One dependable procurement workspace for wholesale spices, custom formulations, COA traceability and private label production.',
      'Browse wholesale', 'Wholesale catalogue',
      '/products/pepper.webp', '/products/pepper.webp', '#29201D', 'left', 'center',
      'Blendsy B2B wholesale spices hero',
      'live', 1, '2026-01-01', '2027-12-31', 'system', now, now
    );
  }

  // 9. Seed initial Weekly Merchandising Collections (D2C & B2B separate controls)
  const collCount = db.prepare('SELECT COUNT(*) as c FROM merchandising_collections').get().c;
  if (collCount === 0) {
    const cStmt = db.prepare(`
      INSERT INTO merchandising_collections (
        slug, title, collection_type, portal, subtitle, status, priority,
        starts_at, ends_at, items_json, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    cStmt.run(
      'trending-this-week-d2c',
      'Trending This Week',
      'trending_week',
      'D2C',
      'Curated weekly spice favourites selected by BLENDSY merchandisers.',
      'live',
      1,
      '2026-11-23',
      '2027-12-31',
      JSON.stringify([
        { productId: 3, order: 0, label: 'Trending #1', promoImage: '' },
        { productId: 2, order: 1, label: 'Coastal Pick', promoImage: '' },
        { productId: 7, order: 2, label: 'Fresh Harvest', promoImage: '' },
        { productId: 12, order: 3, label: '8mm Bold', promoImage: '' },
      ]),
      'system',
      now,
      now
    );
    cStmt.run(
      'b2b-wholesale-essentials',
      'B2B Wholesale Essentials',
      'b2b_essentials',
      'B2B',
      'High-volume commercial lots with COA traceability and tiered MOQ pricing.',
      'live',
      1,
      '2026-11-23',
      '2027-12-31',
      JSON.stringify([
        { productId: 14, order: 0, label: 'Bulk Grade-A', promoImage: '' },
        { productId: 11, order: 1, label: '99.5% Sortex', promoImage: '' },
        { productId: 6, order: 2, label: 'ASTA 118', promoImage: '' },
        { productId: 7, order: 3, label: 'High Curcumin', promoImage: '' },
      ]),
      'system',
      now,
      now
    );
  }

  // 10. Seed Default Subscription Plans (Monthly, 3 Months, 6 Months, 1 Year)
  const planCount = db.prepare('SELECT COUNT(*) as c FROM subscription_plans').get().c;
  if (planCount === 0) {
    const pStmt = db.prepare(`
      INSERT INTO subscription_plans (slug, name, duration_months, discount_percent, default_frequency, description, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    pStmt.run('monthly', 'Monthly', 1, 5, 'Every 30 days', 'Flexible monthly replenishment with 5% subscriber savings. Pause or cancel anytime.', now, now);
    pStmt.run('3-months', '3 Months', 3, 10, 'Every 30 days', 'Quarterly fresh-milled spice deliveries with 10% savings and priority harvest allocation.', now, now);
    pStmt.run('6-months', '6 Months', 6, 15, 'Every 30 days', 'Half-yearly pantry plan with 15% savings and complimentary airtight refill pouches.', now, now);
    pStmt.run('1-year', '1 Year', 12, 20, 'Every 30 days', 'Annual culinary subscription with maximum 20% savings and early access to seasonal harvests.', now, now);
  }

  // 11. Seed Interactive Editorial Lookbook Stories across all 7 categories
  const edCount = db.prepare('SELECT COUNT(*) as c FROM editorial_stories').get().c;
  if (edCount === 0) {
    const eStmt = db.prepare(`
      INSERT INTO editorial_stories (
        slug, category, title, intro, content, cover_image, gallery_json, video_url,
        featured_ingredients_json, related_recipes_json, related_product_ids_json,
        collection_cta, status, published_at, author, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, 'Blendsy Editorial', ?, ?)
    `);
    const stories = [
      [
        'malabar-monsoon-pepper-harvest',
        'Spice Stories',
        'Monsoon Harvest: Inside Wayanad’s Single-Origin Black Pepper',
        'How late-winter sun drying and vine-ripened Tellicherry berries build bold piperine warmth.',
        'Along the misty western slopes of Wayanad, pepper vines climb shade-grown silver oak trees. Harvested just as the first berries blush crimson, our Malabar lots are sun-cured on bamboo mats for seven days before cold stone milling preserves their citrusy volatile oils.',
        '/products/pepper.webp',
        JSON.stringify(['/products/pepper.webp', '/products/image-1.jpg']),
        '',
        JSON.stringify(['Tellicherry Black Pepper', 'Green Cardamom', 'Clove Buds']),
        JSON.stringify(['Malabar Pepper Chicken Roast', 'Cracked Pepper Rasam']),
        JSON.stringify([14, 12, 3]),
        'Shop Malabar Harvest',
      ],
      [
        'flavour-of-the-month-lakadong-turmeric',
        'Flavour of the Month',
        'Golden Curcumin: Why Meghalaya’s Lakadong Turmeric Stands Apart',
        'With 7.5%+ natural curcumin, this heirloom rhizome transforms everyday dals and golden milk.',
        'Grown in the mineral-rich hills of Jaintia, Lakadong turmeric is harvested once a year and gently shade-cured to lock in its deep amber pigment. A quarter teaspoon delivers the aroma and warmth of a full spoon of ordinary turmeric.',
        '/products/image-7.jpg',
        JSON.stringify(['/products/image-7.jpg', '/products/garam masala.png']),
        '',
        JSON.stringify(['Lakadong Turmeric', 'Malabar Black Pepper', 'Dry Ginger']),
        JSON.stringify(['Haldi Doodh Elixir', 'Slow-Simmered Tadka Dal']),
        JSON.stringify([7, 14, 2]),
        'Shop Golden Essentials',
      ],
      [
        'the-art-of-slow-roast-blending',
        'The Art of Blending',
        'Temperature, Order & Aroma: The Science of Slow-Roasted Garam Masala',
        'Why roasting whole spices individually before stone grinding unlocks layered fragrance.',
        'Every spice releases its essential oils at a different temperature. Coriander and cumin bloom around 135°C, while green cardamom and mace scorch in seconds. In the Blendsy mill, each botanical is toasted separately, rested overnight, and blended in micro-batches.',
        '/products/garam masala.png',
        JSON.stringify(['/products/garam masala.png', '/products/image-3.jpg']),
        '',
        JSON.stringify(['Royal Cumin', 'Green Cardamom', 'Ceylon Cinnamon', 'Black Pepper']),
        JSON.stringify(['Heirloom Royal Garam Masala Curry', 'Smoked Paneer Makhani']),
        JSON.stringify([3, 11, 12]),
        'Shop Blending Classics',
      ],
      [
        'regional-flavours-coastal-malvan',
        'Regional Flavours',
        'Coastal Fire & Coconut: Exploring Malvani & Chettinad Spice Pantries',
        'From sun-dried Byadgi chillies to stone flower, trace the coastal spice route of South-West India.',
        'Coastal Indian kitchens balance vivid crimson chillies with sweet aromatics like fennel, star anise, and kalpasi (stone flower). Our regional collection pairs medium-heat colour chillies with freshly roasted coriander for velvety gravies.',
        '/products/image-6.jpg',
        JSON.stringify(['/products/image-6.jpg', '/products/image-2.jpg']),
        '',
        JSON.stringify(['Byadgi Red Chilli', 'Coriander Seeds', 'Fennel', 'Star Anise']),
        JSON.stringify(['Malvani Prawn Curry', 'Chettinad Mushroom Roast']),
        JSON.stringify([6, 2, 11]),
        'Shop Regional Flavours',
      ],
      [
        'recipe-editorial-weeknight-biryani',
        'Recipe Editorials',
        'One-Pot Aromatic Biryani: Layering Whole Spices for Restaurant Fragrance',
        'Master the dum-sealing technique with three foundational whole spices and saffron milk.',
        'Great biryani begins in warm ghee. Blooming green cardamom pods, bay leaf, and shahi jeera for twenty seconds infuses every grain of aged basmati before a single spoon of masala touches the pot.',
        '/products/image-12.jpg',
        JSON.stringify(['/products/image-12.jpg', '/products/garam masala.png']),
        '',
        JSON.stringify(['8mm Green Cardamom', 'Shahi Jeera', 'Garam Masala']),
        JSON.stringify(['Awadhi Subz Dum Biryani', 'Smoked Jackfruit Pulao']),
        JSON.stringify([12, 3, 11]),
        'Shop Biryani Pantry',
      ],
      [
        'behind-the-blend-coa-traceability',
        'Behind the Blend',
        'From Farm Lot to Glass Jar: Inside Our ISO 22000 Lab & Traceability Process',
        'How every Blendsy batch is tested for moisture, volatile oil, and zero adulteration.',
        'Transparency is our rarest ingredient. Each incoming harvest lot receives a unique batch code and undergoes moisture, aflatoxin, and volatile oil analysis before entering our small-batch stone mill.',
        '/products/image-11.jpg',
        JSON.stringify(['/products/image-11.jpg', '/products/pepper.webp']),
        '',
        JSON.stringify(['Sortex Cumin 99.5%', 'Tellicherry Pepper', 'Lakadong Turmeric']),
        JSON.stringify(['Roasted Cumin Chaas', 'Everyday Tempering Mix']),
        JSON.stringify([11, 14, 7]),
        'Shop Traceable Lots',
      ],
      [
        'seasonal-collections-winter-warming-spices',
        'Seasonal Collections',
        'Winter Kitchen: Warming Chai, Kahwa & Roasting Spices for Crisp Evenings',
        'Curated bold cardamom, cinnamon, cloves, and fresh ginger blends for cozy seasonal cooking.',
        'As temperatures dip, Indian kitchens lean into sweet-warming aromatics. Discover our winter-harvest green cardamom, whole Malabar pepper, and slow-roasted masala jars ideal for masala chai, spiced stews, and festive baking.',
        '/products/image-3.jpg',
        JSON.stringify(['/products/image-3.jpg', '/products/image-12.jpg']),
        '',
        JSON.stringify(['Green Cardamom', 'Cinnamon Bark', 'Cloves', 'Garam Masala']),
        JSON.stringify(['Kashmiri Spiced Chai', 'Winter Root Vegetable Roast']),
        JSON.stringify([12, 3, 14]),
        'Shop Winter Collection',
      ],
    ];
    for (const s of stories) {
      eStmt.run(...s, now, now, now);
    }
  }

  // 12. Ensure all 10 D2C & B2B Banner Placements exist in content_banners without overwriting existing ones
  const ensureBannerSlot = db.prepare('SELECT id FROM content_banners WHERE portal = ? AND placement = ? LIMIT 1');
  const insertBannerSlot = db.prepare(`
    INSERT INTO content_banners (
      portal, placement, title, subtitle, cta_text, cta_target,
      desktop_image, mobile_image, bg_color, text_align, image_position, alt_text,
      status, priority, starts_at, ends_at, updated_by, published_at, published_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'left', 'center', ?, 'live', ?, '2026-01-01', '2027-12-31', 'system', ?, 'system', ?, ?)
  `);
  const defaultSlots = [
    ['D2C', 'd2c_hero', 'Small-Batch Spices, Freshly Stone Milled.', 'Explore single-origin whole spices, signature masalas, and custom 3D jars.', 'Explore Spices', 'Explore', '/products/garam masala.png', '/products/garam masala.png', '#29201D', 'D2C Homepage Hero', 1],
    ['D2C', 'd2c_trending', 'Trending This Week: Coastal & Malabar Roasts', 'Chef-curated regional spice jars milled in micro-batches.', 'Shop Trending', 'Explore', '/products/image-6.jpg', '/products/image-6.jpg', '#3B2820', 'D2C Trending Banner', 2],
    ['D2C', 'd2c_promo_strip', 'Single-Origin Malabar & Guntur Harvest — Small-Batch Stone Milled', 'Crafted fresh every week. Build your custom masala in the 3D Blend Lab.', 'Open Blend Lab', 'Blend Lab', '/products/garam masala.png', '/products/garam masala.png', '#B64B35', 'D2C Promo Strip', 3],
    ['D2C', 'd2c_category', 'Whole Spices & Heirloom Pods', 'Bold 8mm cardamom, Tellicherry peppercorns, and Lakadong turmeric.', 'Browse Categories', 'Explore', '/products/image-14.jpg', '/products/image-14.jpg', '#416B60', 'D2C Category Banner', 4],
    ['D2C', 'd2c_editorial', 'Editorial Lookbook: Inside the Spice Mill', 'Discover origin stories, roasting science, and seasonal pairings.', 'Read Lookbook', 'Explore', '/products/image-11.jpg', '/products/image-11.jpg', '#29201D', 'D2C Editorial Banner', 5],
    ['D2C', 'd2c_campaign', 'Subscribe & Save up to 20% on Pantry Refills', 'Automated fresh-milled spice deliveries on your schedule.', 'Open My Pantry', 'My Pantry', '/products/image-3.jpg', '/products/image-3.jpg', '#8C4A27', 'D2C Campaign Banner', 6],
    ['B2B', 'b2b_hero', 'Your business, better seasoned.', 'One dependable procurement workspace for wholesale spices, custom formulations, COA traceability and private label production.', 'Browse wholesale', 'Wholesale catalogue', '/products/image-14.jpg', '/products/image-14.jpg', '#29201D', 'B2B Homepage Hero', 1],
    ['B2B', 'b2b_promo', 'Tiered Bulk Pricing on 25 kg & 50 kg Commercial Lots', 'Direct farm-gate procurement with ISO 22000 lab certificates.', 'Order Bulk Lots', 'Bulk orders', '/products/image-12.jpg', '/products/image-12.jpg', '#3A2A22', 'B2B Wholesale Promo', 2],
    ['B2B', 'b2b_campaign', 'Custom Formulations & Private Label Manufacturing', 'Develop proprietary spice blends with dedicated R&D and packaging.', 'Request a Quote', 'Request a quote', '/products/garam masala.png', '/products/garam masala.png', '#416B60', 'B2B Campaign Banner', 3],
    ['B2B', 'b2b_category', 'Export-Grade Whole & Ground Spice Catalogue', 'Sortex 99.5% purity across cumin, pepper, chilli, and turmeric.', 'View Catalogue', 'Wholesale catalogue', '/products/image-7.jpg', '/products/image-7.jpg', '#29201D', 'B2B Category Banner', 4],
  ];
  for (const s of defaultSlots) {
    const exists = ensureBannerSlot.get(s[0], s[1]);
    if (!exists) {
      insertBannerSlot.run(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], now, now, now);
    }
  }
  // Replace checkerboard-background pepper.webp on hero/category banners with authentic whole-spice photography
  db.prepare(`UPDATE content_banners SET desktop_image = '/products/image-14.jpg', mobile_image = '/products/image-14.jpg' WHERE desktop_image = '/products/pepper.webp'`).run();
}
