// Supabase Edge Function: r2-upload-url
// Issues short-lived AWS SigV4 presigned PUT URLs for Cloudflare R2 after strict role, MIME, and size validation.
// Object keys are strictly server-generated — never trusts user-supplied file paths.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient, hasStaffPermission, recordAuditLog } from '../_shared/authGuard.ts';
import { signR2PresignedPutUrl } from '../_shared/crypto.ts';

export const ALLOWED_MIME_EXT: Record<string, { ext: string; maxBytes: number }> = {
  'image/png': { ext: 'png', maxBytes: 10 * 1024 * 1024 },
  'image/jpeg': { ext: 'jpg', maxBytes: 10 * 1024 * 1024 },
  'image/webp': { ext: 'webp', maxBytes: 10 * 1024 * 1024 },
  'video/mp4': { ext: 'mp4', maxBytes: 25 * 1024 * 1024 },
  'video/webm': { ext: 'webm', maxBytes: 25 * 1024 * 1024 },
  'application/pdf': { ext: 'pdf', maxBytes: 12 * 1024 * 1024 },
};

const FOLDER_PERMISSIONS: Record<string, { staffModule: string; allowCreator?: boolean; allowB2B?: boolean; allowPdf?: boolean }> = {
  products: { staffModule: 'products', allowCreator: true },
  banners: { staffModule: 'settings' },
  editorial: { staffModule: 'settings' },
  creators: { staffModule: 'recipes', allowCreator: true },
  staff: { staffModule: 'staff_management' },
  coa: { staffModule: 'production', allowPdf: true },
  kyc: { staffModule: 'customers', allowB2B: true, allowPdf: true },
  private_label: { staffModule: 'customers', allowB2B: true, allowPdf: true },
};

export function validateUploadRequest(
  folder: string,
  contentType: string,
  fileSizeBytes: number,
  auth: { isStaff: boolean; isSuperAdmin: boolean; hasPerm: (m: string, a: string) => boolean; isVerifiedCreator: boolean; isB2B: boolean }
): { ok: true; ext: string; safeFolder: string } | { ok: false; status: number; error: string } {
  const safeFolder = String(folder || '').trim().toLowerCase();
  const rule = FOLDER_PERMISSIONS[safeFolder];
  if (!rule) {
    return { ok: false, status: 400, error: `Unsupported upload category '${safeFolder}'.` };
  }

  if (safeFolder.includes('..') || safeFolder.includes('/') || safeFolder.includes('\\')) {
    return { ok: false, status: 400, error: 'Invalid upload folder.' };
  }

  const staffAllowed =
    auth.isSuperAdmin ||
    (auth.isStaff && (auth.hasPerm(rule.staffModule, 'create') || auth.hasPerm(rule.staffModule, 'edit')));
  const creatorAllowed = Boolean(rule.allowCreator && auth.isVerifiedCreator);
  const b2bAllowed = Boolean(rule.allowB2B && auth.isB2B);

  if (!staffAllowed && !creatorAllowed && !b2bAllowed) {
    return { ok: false, status: 403, error: 'Forbidden: insufficient permissions to upload to this folder.' };
  }

  const mime = String(contentType || '').trim().toLowerCase();
  const mimeSpec = ALLOWED_MIME_EXT[mime];
  if (!mimeSpec) {
    return { ok: false, status: 400, error: `Unsupported MIME type '${mime}'. Allowed: PNG, JPEG, WEBP, MP4, WEBM, PDF.` };
  }
  if (mime === 'application/pdf' && !rule.allowPdf) {
    return { ok: false, status: 400, error: 'PDF uploads are only permitted for COA, KYC, or private-label documents.' };
  }

  const size = Number(fileSizeBytes || 0);
  if (!Number.isFinite(size) || size <= 0 || size > mimeSpec.maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `File size must be between 1 byte and ${Math.round(mimeSpec.maxBytes / (1024 * 1024))} MB.`,
    };
  }

  return { ok: true, ext: mimeSpec.ext, safeFolder };
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  if (req.method !== 'POST') {
    return jsonErr(req, 405, 'Method not allowed. Use POST.');
  }

  try {
    const service = getServiceClient();
    const ctx = await getAuthContext(req, service);
    if (!ctx) return jsonErr(req, 401, 'Authentication required.');

    const body = await req.json();
    const check = validateUploadRequest(
      body.folder || 'products',
      body.contentType || '',
      Number(body.fileSizeBytes || 0),
      {
        isStaff: ctx.isStaff,
        isSuperAdmin: ctx.isSuperAdmin,
        hasPerm: (m, a) => hasStaffPermission(ctx, m, a),
        isVerifiedCreator: ctx.isVerifiedCreator,
        isB2B: ctx.roles.includes('b2b'),
      }
    );

    if (!check.ok) {
      return jsonErr(req, check.status, check.error);
    }

    const accountId = Deno.env.get('R2_ACCOUNT_ID') || '';
    const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID') || '';
    const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY') || '';
    const bucketName = Deno.env.get('R2_BUCKET_NAME') || '';
    const publicBaseUrl = (Deno.env.get('R2_PUBLIC_URL') || '').replace(/\/+$/, '');

    if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
      return jsonErr(req, 503, 'Cloudflare R2 credentials are not configured on the server.');
    }

    const now = new Date();
    const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const objectKey = `${check.safeFolder}/${ym}/${crypto.randomUUID()}.${check.ext}`;

    const { uploadUrl, expiresAt } = await signR2PresignedPutUrl({
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      objectKey,
      contentType: String(body.contentType).trim().toLowerCase(),
      expiresSeconds: 300,
    });

    const publicUrl = publicBaseUrl ? `${publicBaseUrl}/${objectKey}` : `https://${bucketName}.${accountId}.r2.dev/${objectKey}`;

    await recordAuditLog(
      service,
      { userId: ctx.userId, email: ctx.email, role: ctx.roles.join(',') },
      'media.presign_put',
      'r2_object',
      objectKey,
      { folder: check.safeFolder, contentType: body.contentType, fileSizeBytes: body.fileSizeBytes },
      req
    );

    return jsonOk(req, {
      uploadUrl,
      objectKey,
      publicUrl,
      expiresAt,
      requiredHeaders: { 'Content-Type': String(body.contentType).trim().toLowerCase() },
    });
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Upload presign failed.');
  }
});
