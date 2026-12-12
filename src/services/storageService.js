import { getSupabaseAccessToken, getSupabaseUrl, isSupabaseConfigured, supabase } from './supabaseClient';
import {
  buildBatchCoaPath,
  buildOrderInvoicePath,
  buildProductGalleryPath,
  buildProductPrimaryPath,
  buildUserAvatarPath,
  buildUserDocumentPath,
  extractFileExtension,
  resolveMediaUrl,
} from '../lib/storagePaths';

export const STORAGE_BUCKETS = {
  PRODUCT_IMAGES: 'product-images',
  COA_DOCUMENTS: 'coa-documents',
  INVOICES: 'invoices',
};

export const BUCKET_CONFIG = {
  [STORAGE_BUCKETS.PRODUCT_IMAGES]: {
    isPublic: true,
    maxBytes: 5 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp', 'image/avif'],
  },
  [STORAGE_BUCKETS.COA_DOCUMENTS]: {
    isPublic: true,
    maxBytes: 10 * 1024 * 1024,
    allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
  },
  [STORAGE_BUCKETS.INVOICES]: {
    isPublic: false,
    maxBytes: 10 * 1024 * 1024,
    allowedMimes: ['application/pdf'],
  },
};

function sanitizeSegment(raw, fallback = 'file') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildStorageObjectPath(file, { bucket = STORAGE_BUCKETS.PRODUCT_IMAGES, folder = '', userId = '', path = '' } = {}) {
  if (path) {
    const normalized = String(path).replace(/^\/+/, '').replace(/\.\./g, '');
    if (bucket === STORAGE_BUCKETS.INVOICES && userId && !normalized.startsWith(`${userId}/`)) {
      return `${sanitizeSegment(userId)}/${normalized}`;
    }
    return normalized;
  }

  const now = new Date();
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const safeName = sanitizeSegment(file?.name || 'asset', 'asset');
  const uniqueName = `${generateId()}-${safeName}`;

  if (bucket === STORAGE_BUCKETS.INVOICES) {
    const ownerPrefix = userId ? sanitizeSegment(userId) : 'gst-invoices';
    const subFolder = folder ? `${sanitizeSegment(folder)}/` : '';
    return `${ownerPrefix}/${subFolder}${ym}/${uniqueName}`;
  }

  const safeFolder = folder
    ? String(folder)
        .split('/')
        .map((part) => sanitizeSegment(part, ''))
        .filter(Boolean)
        .join('/')
    : '';

  return safeFolder ? `${safeFolder}/${ym}/${uniqueName}` : `${ym}/${uniqueName}`;
}

export function validateFileForBucket(file, bucket) {
  if (!file) throw new Error('No file provided for upload.');
  const policy = BUCKET_CONFIG[bucket];
  if (!policy) return;

  if (file.size > policy.maxBytes) {
    const maxMb = Math.round(policy.maxBytes / (1024 * 1024));
    throw new Error(`File exceeds ${maxMb} MB limit for bucket "${bucket}".`);
  }

  const mime = String(file.type || '').toLowerCase();
  if (mime && !policy.allowedMimes.includes(mime)) {
    throw new Error(`Unsupported file type "${mime}" for "${bucket}". Allowed: ${policy.allowedMimes.join(', ')}.`);
  }
}

/**
 * Primary storage uploader: uploads directly to Supabase Storage (`product-images`, `coa-documents`, `invoices`)
 * and returns a public URL (public buckets) or signed URL (private `invoices` bucket).
 */
export async function uploadToSupabaseStorage(
  file,
  {
    bucket = STORAGE_BUCKETS.PRODUCT_IMAGES,
    folder = '',
    userId = '',
    path = '',
    upsert = true,
    signedUrlExpiresIn = 3600,
  } = {}
) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase Storage is not configured (missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY).');
  }

  validateFileForBucket(file, bucket);
  const objectPath = buildStorageObjectPath(file, { bucket, folder, userId, path });

  const { data: uploadData, error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(objectPath, file, {
      cacheControl: '3600',
      contentType: file.type || undefined,
      upsert,
    });

  if (uploadError) {
    throw new Error(uploadError.message || `Supabase Storage upload failed for "${bucket}".`);
  }

  const storedPath = uploadData?.path || objectPath;
  const isPrivate = !(BUCKET_CONFIG[bucket]?.isPublic ?? true);

  if (isPrivate) {
    const { data: signedData, error: signedErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(storedPath, signedUrlExpiresIn);

    if (signedErr || !signedData?.signedUrl) {
      throw new Error(signedErr?.message || 'Uploaded invoice but could not create signed download URL.');
    }

    return {
      url: signedData.signedUrl,
      signedUrl: signedData.signedUrl,
      path: storedPath,
      bucket,
      isPrivate: true,
      provider: 'supabase-storage',
    };
  }

  const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(storedPath);
  const publicUrl = publicData?.publicUrl || '';
  if (!publicUrl) {
    throw new Error(`Uploaded asset to "${bucket}" but failed to resolve public URL.`);
  }

  return {
    url: publicUrl,
    publicUrl,
    path: storedPath,
    bucket,
    isPrivate: false,
    provider: 'supabase-storage',
  };
}

/**
 * Creates a fresh time-limited signed URL for a private GST invoice PDF in `invoices`.
 */
export async function getInvoiceSignedUrl(path, expiresIn = 3600) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase Storage is not configured.');
  }
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKETS.INVOICES)
    .createSignedUrl(cleanPath, expiresIn);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate signed invoice URL.');
  }
  return data.signedUrl;
}

/**
 * R2 adapter fallback: preserves compatibility with the `r2-upload-url` Edge Function
 * when `VITE_STORAGE_PROVIDER=r2` is explicitly selected.
 */
export async function uploadViaR2Presign(file, { folder = 'products', accessToken = '' } = {}) {
  const baseUrl = getSupabaseUrl();
  if (!baseUrl) throw new Error('VITE_SUPABASE_URL is required for R2 presign fallback.');

  const token = accessToken || (await getSupabaseAccessToken());
  const presignRes = await fetch(`${baseUrl}/functions/v1/r2-upload-url`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      folder,
      contentType: file.type || 'application/octet-stream',
      fileSizeBytes: file.size,
    }),
  });

  const presignData = await presignRes.json().catch(() => ({}));
  if (!presignRes.ok || !presignData.uploadUrl) {
    throw new Error(presignData.error || `R2 presign failed (${presignRes.status})`);
  }

  const putRes = await fetch(presignData.uploadUrl, {
    method: 'PUT',
    headers: presignData.requiredHeaders || { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error(`R2 direct upload failed (${putRes.status})`);
  }

  return {
    url: presignData.publicUrl,
    publicUrl: presignData.publicUrl,
    path: presignData.objectKey,
    bucket: 'r2',
    isPrivate: false,
    provider: 'r2',
  };
}

/**
 * Unified storage upload entrypoint:
 * 1. Primary: Supabase Storage (`product-images`, `coa-documents`, `invoices`)
 * 2. Optional R2 adapter fallback when `VITE_STORAGE_PROVIDER === 'r2'`
 * 3. Optional local server fallback when running local Node admin without a Supabase JWT session
 */
export async function uploadStorageAsset(file, options = {}) {
  const r2Base = String(
    import.meta.env.VITE_R2_PUBLIC_BASE_URL || import.meta.env.VITE_R2_PUBLIC_URL || ''
  ).trim();
  const explicitProvider = String(options.provider || import.meta.env.VITE_STORAGE_PROVIDER || '').trim().toLowerCase();
  const configuredProvider = explicitProvider || (r2Base && !r2Base.includes('your-') ? 'r2' : 'supabase');
  const bucket = options.bucket || STORAGE_BUCKETS.PRODUCT_IMAGES;

  if (configuredProvider === 'r2') {
    try {
      return await uploadViaR2Presign(file, {
        folder: options.folder || (bucket === STORAGE_BUCKETS.COA_DOCUMENTS ? 'coa' : 'products'),
        accessToken: options.accessToken,
      });
    } catch (r2Err) {
      // Transparent fallback to Supabase Storage if R2 secrets are not yet configured on Edge Functions
      if (explicitProvider === 'r2' && !isSupabaseConfigured()) throw r2Err;
    }
  }

  if (isSupabaseConfigured()) {
    const token = await getSupabaseAccessToken();
    const policy = BUCKET_CONFIG[bucket];
    const mime = String(file?.type || '').toLowerCase();
    const bucketSupportsMime = !policy || !mime || policy.allowedMimes.includes(mime);

    if (token && bucketSupportsMime) {
      return uploadToSupabaseStorage(file, { ...options, bucket });
    }

    if (!options.localFallback) {
      return uploadToSupabaseStorage(file, { ...options, bucket });
    }

    // Attempt Supabase Storage first when MIME matches; if no Supabase session exists in local Node mode, fall back cleanly
    if (bucketSupportsMime) {
      try {
        return await uploadToSupabaseStorage(file, { ...options, bucket });
      } catch (err) {
        if (token) throw err;
      }
    }
  }

  if (typeof options.localFallback === 'function') {
    return options.localFallback(file);
  }

  return uploadToSupabaseStorage(file, { ...options, bucket });
}

export function uploadProductImage(file, options = {}) {
  const ext = extractFileExtension(file, 'png');
  const path = options.path || (options.sku ? buildProductPrimaryPath(options.sku, ext) : '');
  return uploadStorageAsset(file, {
    ...options,
    bucket: STORAGE_BUCKETS.PRODUCT_IMAGES,
    folder: options.folder || 'products',
    path,
  });
}

export function uploadProductGalleryImage(file, { sku, index = 0, ...options } = {}) {
  const ext = extractFileExtension(file, 'png');
  return uploadStorageAsset(file, {
    ...options,
    bucket: STORAGE_BUCKETS.PRODUCT_IMAGES,
    folder: options.folder || 'products',
    path: options.path || buildProductGalleryPath(sku, index, ext),
  });
}

export function uploadUserAvatar(file, { userId, ...options } = {}) {
  const ext = extractFileExtension(file, 'png');
  return uploadStorageAsset(file, {
    ...options,
    bucket: STORAGE_BUCKETS.PRODUCT_IMAGES,
    folder: options.folder || 'users',
    path: options.path || buildUserAvatarPath(userId, ext),
  });
}

export function uploadUserDocument(file, { userId, docType = 'document', ...options } = {}) {
  const ext = extractFileExtension(file, 'pdf');
  return uploadStorageAsset(file, {
    ...options,
    bucket: options.bucket || STORAGE_BUCKETS.COA_DOCUMENTS,
    folder: options.folder || 'users',
    path: options.path || buildUserDocumentPath(userId, docType, ext),
  });
}

export function uploadCoaDocument(file, options = {}) {
  const ext = extractFileExtension(file, 'pdf');
  const path = options.path || (options.batchCode ? buildBatchCoaPath(options.batchCode, ext) : '');
  return uploadStorageAsset(file, {
    ...options,
    bucket: STORAGE_BUCKETS.COA_DOCUMENTS,
    folder: options.folder || 'coa',
    path,
  });
}

export function uploadInvoicePdf(file, options = {}) {
  const path =
    options.path ||
    (options.userId && options.orderNumber
      ? buildOrderInvoicePath(options.userId, options.orderNumber)
      : '');
  return uploadStorageAsset(file, {
    ...options,
    bucket: STORAGE_BUCKETS.INVOICES,
    folder: options.folder || 'gst',
    path,
  });
}

export {
  buildBatchCoaPath,
  buildOrderInvoicePath,
  buildProductGalleryPath,
  buildProductPrimaryPath,
  buildUserAvatarPath,
  buildUserDocumentPath,
  extractFileExtension,
  resolveMediaUrl,
};
