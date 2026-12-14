import { invokeEdgeFunction } from './supabaseClient';
import { triggerSheetsSync } from './sheetsSyncService';

let razorpayScriptPromise = null;

/**
 * Lazily loads Razorpay Checkout JS only when the backend returns a live Razorpay order.
 */
export function loadRazorpaySdk() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => {
        if (window.Razorpay) resolve(window.Razorpay);
        else reject(new Error('Razorpay SDK loaded but window.Razorpay is unavailable.'));
      };
      script.onerror = () => {
        razorpayScriptPromise = null;
        reject(new Error('Failed to load Razorpay Checkout SDK.'));
      };
      document.head.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

/**
 * Opens live Razorpay Checkout for a server-created order and verifies signature server-side.
 * Only invoked automatically when `checkout-order/create` returns `requiresOnlinePayment: true`.
 */
export async function launchLiveRazorpayCheckout({
  orderId,
  razorpayOrderId,
  amountPaise,
  currency = 'INR',
  keyId,
  preferredMethod,
  customer = {},
  onVerified,
  onCancelled,
  onError,
}) {
  const activeKey = String(keyId || import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim();
  if (!activeKey || !razorpayOrderId) {
    return { skipped: true };
  }

  const RazorpayCtor = await loadRazorpaySdk();
  const methodKey = ['upi', 'card', 'netbanking', 'wallet'].includes(String(preferredMethod || '').toLowerCase())
    ? String(preferredMethod).toLowerCase()
    : '';

  return new Promise((resolve) => {
    let settled = false;
    const rzp = new RazorpayCtor({
      key: activeKey,
      amount: Number(amountPaise || 0),
      currency,
      name: 'Blendsy',
      description: `Order ${orderId}`,
      order_id: razorpayOrderId,
      prefill: {
        name: customer.name || '',
        email: customer.email || '',
        contact: customer.phone || '',
        ...(methodKey ? { method: methodKey } : {}),
      },
      ...(methodKey
        ? {
            config: {
              display: {
                blocks: {
                  preferred: {
                    name: `Pay via ${methodKey.toUpperCase()}`,
                    instruments: [{ method: methodKey }],
                  },
                },
                sequence: ['block.preferred'],
                preferences: { show_default_blocks: true },
              },
            },
          }
        : {}),
      theme: { color: '#9E2B25' },
      handler: async (response) => {
        if (settled) return;
        settled = true;
        try {
          const verification = await invokeEdgeFunction('checkout-order/verify-payment', {
            method: 'POST',
            body: {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            },
          });
          triggerSheetsSync('order_payment_verified');
          onVerified?.(verification);
          resolve({ verified: true, verification });
        } catch (err) {
          onError?.(err);
          resolve({ verified: false, error: err });
        }
      },
      modal: {
        ondismiss: async () => {
          if (settled) return;
          settled = true;
          try {
            await invokeEdgeFunction('checkout-order/release-payment', {
              method: 'POST',
              body: { orderId },
            });
            triggerSheetsSync('order_payment_released');
          } catch {
            // Best-effort release
          }
          onCancelled?.();
          resolve({ cancelled: true });
        },
      },
    });

    rzp.on('payment.failed', (failure) => {
      if (settled) return;
      settled = true;
      const err = new Error(failure?.error?.description || 'Payment failed in Razorpay.');
      onError?.(err);
      resolve({ failed: true, error: err });
    });

    rzp.open();
  });
}

/**
 * Opens live Razorpay Checkout for a My Pantry subscription and verifies payment server-side.
 */
export async function launchSubscriptionRazorpayCheckout({
  subscriptionId,
  razorpayOrderId,
  amountPaise,
  currency = 'INR',
  keyId,
  productName = 'Blendsy Subscription',
  planName = 'Recurring Plan',
  customer = {},
  onVerified,
  onCancelled,
  onError,
}) {
  const activeKey = String(keyId || import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim();
  if (!activeKey || !razorpayOrderId || !subscriptionId) {
    return { skipped: true };
  }

  const RazorpayCtor = await loadRazorpaySdk();

  return new Promise((resolve) => {
    let settled = false;
    const rzp = new RazorpayCtor({
      key: activeKey,
      amount: Number(amountPaise || 0),
      currency,
      name: 'Blendsy',
      description: `${productName} · ${planName}`,
      order_id: razorpayOrderId,
      prefill: {
        name: customer.name || '',
        email: customer.email || '',
        contact: customer.phone || '',
      },
      theme: { color: '#9E2B25' },
      handler: async (response) => {
        if (settled) return;
        settled = true;
        try {
          const verification = await invokeEdgeFunction(
            `checkout-order/subscriptions/${encodeURIComponent(subscriptionId)}/verify-payment`,
            {
              method: 'POST',
              body: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            }
          );
          onVerified?.(verification);
          resolve({ verified: true, verification });
        } catch (err) {
          onError?.(err);
          resolve({ verified: false, error: err });
        }
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          onCancelled?.();
          resolve({ cancelled: true });
        },
      },
    });

    rzp.on('payment.failed', (failure) => {
      if (settled) return;
      settled = true;
      const err = new Error(failure?.error?.description || 'Subscription payment failed in Razorpay.');
      onError?.(err);
      resolve({ failed: true, error: err });
    });

    rzp.open();
  });
}
