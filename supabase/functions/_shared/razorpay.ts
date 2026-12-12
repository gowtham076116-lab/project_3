// Real Razorpay REST API & Cryptographic Signature Verification
import { hmacSha256Hex, timingSafeEqualStr } from './crypto.ts';

export interface RazorpayOrderRequest {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export async function createRazorpayOrder(input: RazorpayOrderRequest): Promise<RazorpayOrderResponse> {
  const keyId = Deno.env.get('RAZORPAY_KEY_ID') || '';
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';
  if (!keyId || !keySecret) {
    throw new Error('Payment gateway credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.');
  }

  const basic = btoa(`${keyId}:${keySecret}`);
  const resp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(input.amountPaise),
      currency: input.currency || 'INR',
      receipt: input.receipt,
      notes: input.notes || {},
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Razorpay order creation failed (${resp.status}): ${errText.slice(0, 240)}`);
  }
  return await resp.json();
}

export async function verifyRazorpayCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  providedSignature: string,
  secretOverride?: string
): Promise<boolean> {
  const secret = secretOverride ?? (Deno.env.get('RAZORPAY_KEY_SECRET') || '');
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !providedSignature) return false;
  const expected = await hmacSha256Hex(secret, `${razorpayOrderId}|${razorpayPaymentId}`);
  return timingSafeEqualStr(expected, providedSignature.trim().toLowerCase());
}

export async function verifyRazorpayWebhookSignature(
  rawBody: string,
  headerSignature: string,
  secretOverride?: string
): Promise<boolean> {
  const secret = secretOverride ?? (Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '');
  if (!secret || !rawBody || !headerSignature) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return timingSafeEqualStr(expected, headerSignature.trim().toLowerCase());
}
