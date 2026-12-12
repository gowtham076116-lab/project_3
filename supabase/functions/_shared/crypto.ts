// Pure WebCrypto HMAC-SHA256, SHA-256, Constant-Time Compare & AWS SigV4 R2 Presigner
const enc = new TextEncoder();

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const buf = typeof data === 'string' ? enc.encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return toHex(new Uint8Array(hash));
}

export async function hmacSha256Raw(key: string | Uint8Array, data: string): Promise<Uint8Array> {
  const rawKey = typeof key === 'string' ? enc.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  return toHex(await hmacSha256Raw(secret, payload));
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aa = enc.encode(String(a || ''));
  const bb = enc.encode(String(b || ''));
  if (aa.length !== bb.length || aa.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) {
    diff |= aa[i] ^ bb[i];
  }
  return diff === 0;
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

export interface R2PresignInput {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  objectKey: string;
  contentType: string;
  expiresSeconds?: number;
  now?: Date;
}

/**
 * Generates an AWS Signature Version 4 presigned PUT URL for Cloudflare R2.
 * Object key is strictly server-generated; never accepts user-supplied paths.
 */
export async function signR2PresignedPutUrl(input: R2PresignInput): Promise<{ uploadUrl: string; expiresAt: string }> {
  const now = input.now || new Date();
  const expiresSeconds = Math.max(60, Math.min(input.expiresSeconds ?? 300, 900));
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const host = `${input.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = input.objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeRfc3986(input.bucketName)}/${cleanKey.split('/').map(encodeRfc3986).join('/')}`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${input.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', 'content-type;host'],
  ];
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `content-type:${input.contentType}\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256Raw(`AWS4${input.secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256Raw(kDate, region);
  const kService = await hmacSha256Raw(kRegion, service);
  const kSigning = await hmacSha256Raw(kService, 'aws4_request');
  const signature = toHex(await hmacSha256Raw(kSigning, stringToSign));

  const uploadUrl = `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
  const expiresAt = new Date(now.getTime() + expiresSeconds * 1000).toISOString();
  return { uploadUrl, expiresAt };
}
