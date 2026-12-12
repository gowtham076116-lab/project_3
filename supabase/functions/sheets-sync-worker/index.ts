// Supabase Edge Function: sheets-sync-worker
// Processes product_sheet_outbox (Products_Inventory), user_sheet_outbox (Users_Activity),
// and order_sheet_outbox (Customer_Orders) rows with schema-cache retry/exponential backoff
// and pushes updates to Google Apps Script with HMAC-SHA256 authentication.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient } from '../_shared/authGuard.ts';
import { hmacSha256Hex, timingSafeEqualStr } from '../_shared/crypto.ts';

const FORBIDDEN_PII_KEYS = new Set([
  'password',
  'password_hash',
  'secret',
  'razorpay_key_secret',
  'service_role_key',
  'customer_email',
  'customer_phone',
  'delivery_address',
  'phone',
  'email',
  'gstin',
]);

const FORBIDDEN_SECRET_KEYS = new Set([
  'password',
  'password_hash',
  'encrypted_password',
  'secret',
  'razorpay_key_secret',
  'service_role_key',
  'access_token',
  'refresh_token',
]);

export function sanitizeSheetPayload(raw: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    'product_id',
    'sku',
    'name',
    'category',
    'unit',
    'base_price',
    'mrp',
    'discount_price',
    'wholesale_price',
    'moq_kg',
    'available_stock',
    'published',
    'archived',
    'updated_at',
    'deleted_at',
  ];
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in raw && !FORBIDDEN_PII_KEYS.has(key)) {
      out[key] = raw[key];
    }
  }
  return out;
}

export function sanitizeUserSheetPayload(raw: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    'user_id',
    'full_name',
    'email',
    'phone',
    'role',
    'account_status',
    'session_status',
    'last_sign_in_at',
    'last_logout_at',
    'created_at',
    'updated_at',
  ];
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (!FORBIDDEN_SECRET_KEYS.has(key)) {
      out[key] = key in raw ? raw[key] : null;
    }
  }
  return out;
}

export function sanitizeOrderSheetPayload(raw: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    'order_id',
    'order_number',
    'customer_name',
    'customer_email',
    'customer_phone',
    'order_type',
    'items_summary',
    'total_items_qty',
    'subtotal',
    'discount_amount',
    'shipping_fee',
    'grand_total',
    'payment_method',
    'payment_status',
    'order_status',
    'shipping_location',
    'created_at',
    'updated_at',
  ];
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (!FORBIDDEN_SECRET_KEYS.has(key)) {
      out[key] = key in raw ? raw[key] : null;
    }
  }
  return out;
}

interface PostgrestErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

interface OutboxStats {
  processed: number;
  sent: number;
  failed: number;
}

const PRODUCT_OUTBOX_TABLE = 'product_sheet_outbox';
const USER_OUTBOX_TABLE = 'user_sheet_outbox';
const ORDER_OUTBOX_TABLE = 'order_sheet_outbox';
const OUTBOX_BATCH_LIMIT = 25;
const SCHEMA_CACHE_MAX_ATTEMPTS = 4;
const SCHEMA_CACHE_BASE_DELAY_MS = 350;

function isSchemaCacheError(err: PostgrestErrorLike | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '');
  return (
    code === 'PGRST002' ||
    code === 'PGRST205' ||
    /schema cache|retrying/i.test(msg)
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function queryWithSchemaCacheRetry<T>(
  operation: () => Promise<{ data: T; error: PostgrestErrorLike | null }>,
  maxAttempts = SCHEMA_CACHE_MAX_ATTEMPTS
): Promise<{ data: T; error: PostgrestErrorLike | null; attempts: number }> {
  let attempt = 0;
  let lastResult: { data: T; error: PostgrestErrorLike | null } = {
    data: null as unknown as T,
    error: null,
  };

  while (attempt < maxAttempts) {
    attempt++;
    lastResult = await operation();
    if (!lastResult.error || !isSchemaCacheError(lastResult.error) || attempt >= maxAttempts) {
      return { ...lastResult, attempts: attempt };
    }
    const backoffMs = SCHEMA_CACHE_BASE_DELAY_MS * Math.pow(2, attempt - 1);
    await sleep(backoffMs);
  }

  return { ...lastResult, attempts: attempt };
}

function buildOutboxErrorContext(
  table: string,
  err: PostgrestErrorLike,
  attempts: number
): Record<string, unknown> {
  const schemaCacheReloading = isSchemaCacheError(err);
  return {
    table: `public.${table}`,
    schema: 'public',
    code: err.code || null,
    details: err.details || null,
    hint:
      err.hint ||
      (schemaCacheReloading
        ? `PostgREST schema cache is temporarily reloading. Verify GRANT ALL ON TABLE public.${table} TO service_role and run NOTIFY pgrst, 'reload schema'; if this persists.`
        : `Verify public.${table} exists and service_role has privileges on schema public.`),
    attempts,
    retryable: schemaCacheReloading,
  };
}

async function deliverSignedPayload(
  appsScriptUrl: string,
  sharedSecret: string,
  payload: Record<string, unknown>
): Promise<void> {
  const bodyStr = JSON.stringify(payload);
  const signature = await hmacSha256Hex(sharedSecret, bodyStr);

  const targetUrl = new URL(appsScriptUrl);
  targetUrl.searchParams.set('sig', signature);
  const resp = await fetch(targetUrl.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Blendsy-Signature': signature,
    },
    body: bodyStr,
  });

  const rawText = await resp.text();
  if (!resp.ok) {
    throw new Error(`Apps Script HTTP ${resp.status}: ${rawText.slice(0, 200)}`);
  }

  // Apps Script Web Apps return HTTP 200 even on JSON { ok: false, error: "..." }.
  // Explicitly verify resJson.ok === true so delivery errors are never hidden.
  let resJson: { ok?: boolean; error?: string } | null = null;
  try {
    resJson = JSON.parse(rawText);
  } catch {
    throw new Error(`Apps Script returned non-JSON response: ${rawText.slice(0, 200)}`);
  }

  if (!resJson || resJson.ok !== true) {
    const errMsg = resJson?.error ? String(resJson.error) : `Apps Script returned ok !== true: ${rawText.slice(0, 200)}`;
    throw new Error(errMsg);
  }
}

async function processOutboxTable(params: {
  service: ReturnType<typeof getServiceClient>;
  table: string;
  appsScriptUrl: string;
  sharedSecret: string;
  nowIso: string;
  buildPayload: (row: Record<string, unknown>) => Record<string, unknown>;
}): Promise<{ stats?: OutboxStats; error?: PostgrestErrorLike; attempts: number }> {
  const { service, table, appsScriptUrl, sharedSecret, nowIso, buildPayload } = params;

  const {
    data: rows,
    error: fetchErr,
    attempts: fetchAttempts,
  } = await queryWithSchemaCacheRetry(() =>
    service
      .from(table)
      .select('*')
      .in('status', ['pending', 'failed'])
      .lte('next_retry_at', nowIso)
      .order('id', { ascending: true })
      .limit(OUTBOX_BATCH_LIMIT)
  );

  if (fetchErr) {
    return { error: fetchErr, attempts: fetchAttempts };
  }

  const list = (rows || []) as Record<string, unknown>[];
  if (list.length === 0) {
    return { stats: { processed: 0, sent: 0, failed: 0 }, attempts: fetchAttempts };
  }

  let sent = 0;
  let failed = 0;

  for (const row of list) {
    const nextAttempt = Number(row.attempts || 0) + 1;
    await queryWithSchemaCacheRetry(() =>
      service
        .from(table)
        .update({ status: 'processing', attempts: nextAttempt })
        .eq('id', row.id)
    );

    try {
      const safePayload = buildPayload(row);
      await deliverSignedPayload(appsScriptUrl, sharedSecret, safePayload);

      await queryWithSchemaCacheRetry(() =>
        service
          .from(table)
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            last_error: '',
          })
          .eq('id', row.id)
      );
      sent++;
    } catch (err) {
      const maxAttempts = Number(row.max_attempts || 5);
      const backoffMinutes = Math.min(60, Math.pow(2, nextAttempt));
      const nextRetry = new Date(Date.now() + backoffMinutes * 60000).toISOString();

      await queryWithSchemaCacheRetry(() =>
        service
          .from(table)
          .update({
            status: nextAttempt >= maxAttempts ? 'dead_letter' : 'failed',
            next_retry_at: nextRetry,
            last_error: String((err as Error).message || 'Sync error').slice(0, 500),
          })
          .eq('id', row.id)
      );
      failed++;
    }
  }

  return {
    stats: { processed: list.length, sent, failed },
    attempts: fetchAttempts,
  };
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  if (req.method !== 'POST') {
    return jsonErr(req, 405, 'Method not allowed. Use POST.');
  }

  try {
    const service = getServiceClient();

    // Authorization:
    // 1. Scheduled cron / CLI via x-worker-secret
    // 2. Real-time frontend trigger via project SUPABASE_ANON_KEY (Bearer or apikey)
    // 3. Authenticated Supabase user JWT
    // Note: This worker accepts ZERO caller payload data and returns ONLY aggregate counts.
    const workerSecret = (Deno.env.get('SHEETS_WORKER_SECRET') || '').trim();
    const providedWorkerSecret = (req.headers.get('x-worker-secret') || '').trim();
    const isCronAuthorized = Boolean(workerSecret && timingSafeEqualStr(workerSecret, providedWorkerSecret));

    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
    const authHeader = (req.headers.get('authorization') || '').trim();
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    const apiKeyHeader = (req.headers.get('apikey') || '').trim();
    const isAnonAuthorized = Boolean(
      anonKey &&
        ((bearerToken && timingSafeEqualStr(anonKey, bearerToken)) ||
          (apiKeyHeader && timingSafeEqualStr(anonKey, apiKeyHeader)))
    );

    if (!isCronAuthorized && !isAnonAuthorized) {
      const ctx = await getAuthContext(req, service);
      if (!ctx) {
        return jsonErr(req, 403, 'Forbidden: valid worker secret, project key, or authenticated session required.');
      }
    }

    const appsScriptUrl = Deno.env.get('GOOGLE_APPS_SCRIPT_URL') || '';
    const sharedSecret = Deno.env.get('GOOGLE_SHEETS_SHARED_SECRET') || '';
    if (!appsScriptUrl || !sharedSecret) {
      return jsonErr(req, 503, 'Google Sheets sync credentials (GOOGLE_APPS_SCRIPT_URL / GOOGLE_SHEETS_SHARED_SECRET) not configured.');
    }

    const nowIso = new Date().toISOString();

    const productResult = await processOutboxTable({
      service,
      table: PRODUCT_OUTBOX_TABLE,
      appsScriptUrl,
      sharedSecret,
      nowIso,
      buildPayload: (row) => ({
        outbox_id: row.id,
        entity_type: 'product',
        event_type: row.event_type,
        product_id: row.product_id,
        data: sanitizeSheetPayload((row.payload || {}) as Record<string, unknown>),
        timestamp: new Date().toISOString(),
      }),
    });

    if (productResult.error) {
      const status = isSchemaCacheError(productResult.error) ? 503 : 500;
      return jsonErr(
        req,
        status,
        productResult.error.message || 'Failed to query product_sheet_outbox.',
        buildOutboxErrorContext(PRODUCT_OUTBOX_TABLE, productResult.error, productResult.attempts)
      );
    }

    const userResult = await processOutboxTable({
      service,
      table: USER_OUTBOX_TABLE,
      appsScriptUrl,
      sharedSecret,
      nowIso,
      buildPayload: (row) => ({
        outbox_id: row.id,
        entity_type: 'user',
        event_type: row.event_type,
        user_id: row.user_id,
        data: sanitizeUserSheetPayload((row.payload || {}) as Record<string, unknown>),
        timestamp: new Date().toISOString(),
      }),
    });

    if (userResult.error) {
      const status = isSchemaCacheError(userResult.error) ? 503 : 500;
      return jsonErr(
        req,
        status,
        userResult.error.message || 'Failed to query user_sheet_outbox.',
        buildOutboxErrorContext(USER_OUTBOX_TABLE, userResult.error, userResult.attempts)
      );
    }

    const orderResult = await processOutboxTable({
      service,
      table: ORDER_OUTBOX_TABLE,
      appsScriptUrl,
      sharedSecret,
      nowIso,
      buildPayload: (row) => ({
        outbox_id: row.id,
        entity_type: 'order',
        event_type: row.event_type,
        order_id: row.order_id,
        data: sanitizeOrderSheetPayload((row.payload || {}) as Record<string, unknown>),
        timestamp: new Date().toISOString(),
      }),
    });

    if (orderResult.error) {
      const status = isSchemaCacheError(orderResult.error) ? 503 : 500;
      return jsonErr(
        req,
        status,
        orderResult.error.message || 'Failed to query order_sheet_outbox.',
        buildOutboxErrorContext(ORDER_OUTBOX_TABLE, orderResult.error, orderResult.attempts)
      );
    }

    const products = productResult.stats || { processed: 0, sent: 0, failed: 0 };
    const users = userResult.stats || { processed: 0, sent: 0, failed: 0 };
    const orders = orderResult.stats || { processed: 0, sent: 0, failed: 0 };

    return jsonOk(req, {
      ok: true,
      processed: products.processed + users.processed + orders.processed,
      products,
      users,
      orders,
    });
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Outbox worker failed.');
  }
});
