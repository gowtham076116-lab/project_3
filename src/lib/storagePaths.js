// Deterministic, sanitized storage object key builders & media URL resolver.
// Supports local public assets (/products/...), full http(s) URLs, Supabase Storage,
// and optional Cloudflare R2 public CDN base URL (VITE_R2_PUBLIC_BASE_URL).

function sanitizePathSegment(value, fallback = 'item') {
  const cleaned = String(value ?? '')
    .trim()
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function sanitizeExt(ext, fallback = 'png') {
  const cleaned = String(ext || '')
    .trim()
    .toLowerCase()
    .replace(/^\.+/, '')
    .replace(/[^a-z0-9]+/g, '');
  return cleaned || fallback;
}

export function extractFileExtension(fileOrName, fallback = 'png') {
  const rawName = typeof fileOrName === 'string' ? fileOrName : fileOrName?.name || '';
  const dotIdx = rawName.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < rawName.length - 1) {
    return sanitizeExt(rawName.slice(dotIdx + 1), fallback);
  }
  const mime = typeof fileOrName === 'object' ? String(fileOrName?.type || '').toLowerCase() : '';
  const mimeMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'application/pdf': 'pdf',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
  };
  return mimeMap[mime] || sanitizeExt(fallback, 'png');
}

export function buildProductPrimaryPath(sku, ext = 'png', timestamp = Date.now()) {
  const safeSku = sanitizePathSegment(sku, 'product');
  const safeExt = sanitizeExt(ext, 'png');
  return `products/${safeSku}/primary-${timestamp}.${safeExt}`;
}

export function buildProductGalleryPath(sku, index = 0, ext = 'png', timestamp = Date.now()) {
  const safeSku = sanitizePathSegment(sku, 'product');
  const safeIdx = Math.max(0, Number.parseInt(String(index), 10) || 0);
  const safeExt = sanitizeExt(ext, 'png');
  return `products/${safeSku}/gallery-${safeIdx}-${timestamp}.${safeExt}`;
}

export function buildUserAvatarPath(userId, ext = 'png', timestamp = Date.now()) {
  const safeUid = sanitizePathSegment(userId, 'anonymous');
  const safeExt = sanitizeExt(ext, 'png');
  return `users/${safeUid}/avatar-${timestamp}.${safeExt}`;
}

export function buildUserDocumentPath(userId, docType = 'document', ext = 'pdf', timestamp = Date.now()) {
  const safeUid = sanitizePathSegment(userId, 'anonymous');
  const safeDoc = sanitizePathSegment(docType, 'document').toLowerCase();
  const safeExt = sanitizeExt(ext, 'pdf');
  return `users/${safeUid}/docs/${safeDoc}-${timestamp}.${safeExt}`;
}

export function buildOrderInvoicePath(userId, orderNumber) {
  const safeUid = sanitizePathSegment(userId, 'anonymous');
  const safeOrder = sanitizePathSegment(orderNumber, 'invoice');
  return `users/${safeUid}/invoices/${safeOrder}.pdf`;
}

export function buildBatchCoaPath(batchCode, ext = 'pdf', timestamp = Date.now()) {
  const safeBatch = sanitizePathSegment(batchCode, 'batch');
  const safeExt = sanitizeExt(ext, 'pdf');
  return `coa/${safeBatch}/coa-${timestamp}.${safeExt}`;
}

/**
 * Resolves any stored media reference cleanly:
 * - Full http(s)://, data:, or blob: URLs are returned as-is.
 * - Local static public assets (/products/..., /images/..., /...) are returned as-is.
 * - Relative storage object keys are prefixed with VITE_R2_PUBLIC_BASE_URL when configured,
 *   or resolved against Supabase Storage public bucket URLs when VITE_SUPABASE_URL is set.
 */
export function resolveMediaUrl(pathOrUrl, { bucket } = {}) {
  const raw = String(pathOrUrl || '').trim();
  if (!raw) return '';

  if (/^(https?:|data:|blob:)/i.test(raw)) {
    return raw;
  }

  if (raw.startsWith('/')) {
    return raw;
  }

  const cleanKey = raw.replace(/^\/+/, '');
  const r2Base = String(
    import.meta.env.VITE_R2_PUBLIC_BASE_URL || import.meta.env.VITE_R2_PUBLIC_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (r2Base) {
    return `${r2Base}/${cleanKey}`;
  }

  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (supabaseUrl) {
    const inferredBucket = bucket || (cleanKey.startsWith('coa/') ? 'coa-documents' : 'product-images');
    return `${supabaseUrl}/storage/v1/object/public/${inferredBucket}/${cleanKey}`;
  }

  return `/${cleanKey}`;
}
