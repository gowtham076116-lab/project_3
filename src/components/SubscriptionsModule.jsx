import React, { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Download,
  Edit3,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  X,
  XCircle,
} from 'lucide-react';
import { money } from '../data/catalog';
import { launchSubscriptionRazorpayCheckout } from '../services/razorpayService';
import { invokeEdgeFunction, isSupabaseConfigured } from '../services/supabaseClient';

const FREQUENCIES = ['Every 15 days', 'Every 30 days', 'Every 45 days', 'Every 60 days', 'Every 90 days'];

function isGibberishSubText(raw) {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (/(.)\1{3,}/i.test(s)) return true;
  const alphaTokens = s.split(/[^a-zA-Z]+/).filter(Boolean);
  if (alphaTokens.length === 0) return true;
  for (const tok of alphaTokens) {
    if (tok.length >= 6 && /[bcdfghjklmnpqrstvwxyz]{6,}/i.test(tok)) return true;
    if (tok.length >= 6 && !/[aeiou]/i.test(tok)) return true;
    if (tok.length >= 12) {
      const vowels = (tok.match(/[aeiou]/gi) || []).length;
      if (vowels / tok.length < 0.18) return true;
    }
  }
  return false;
}

function validateSubscriptionAddress(addr) {
  const name = String(addr?.name || '').trim();
  const phone = String(addr?.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const street = String(addr?.address || '').trim();
  const city = String(addr?.city || '').trim();
  const pin = String(addr?.pin || '').replace(/\D/g, '');
  if (!/[a-zA-Z]{2,}/.test(name) || isGibberishSubText(name)) {
    return { error: 'Enter a valid recipient full name (at least 2 real letters).' };
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    return { error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' };
  }
  const words = street.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  if (street.length < 8 || words.length < 2 || !/[aeiou]/i.test(street) || isGibberishSubText(street)) {
    return { error: 'Enter a complete delivery address (at least 8 characters and 2 real words).' };
  }
  if (!/[a-zA-Z]{2,}/.test(city) || isGibberishSubText(city)) {
    return { error: 'Enter a valid city name.' };
  }
  if (!/^[1-9]\d{5}$/.test(pin)) {
    return { error: 'Enter a valid 6-digit Indian PIN code.' };
  }
  return {
    cleaned: {
      ...addr,
      name,
      phone,
      address: street,
      line1: street,
      city,
      pin,
      pincode: pin,
      formatted_address: [name, street, city, pin].filter(Boolean).join(', '),
    },
  };
}

function normalizeSubscriptionRow(s) {
  if (!s) return s;
  return {
    ...s,
    reminderEnabled: typeof s.reminderEnabled === 'boolean' ? s.reminderEnabled : Boolean(s.reminder_enabled),
    deliveryAddress: s.deliveryAddress || s.delivery_address || {},
    deliveries: s.deliveries || s.subscription_deliveries || [],
  };
}

export function SubscribeProductModal({ product, user, onClose, onCreated, setToast, onRequireAuth }) {
  const [plans, setPlans] = useState([]);
  const [paymentInfo, setPaymentInfo] = useState(null);
  const [planId, setPlanId] = useState('');
  const [frequency, setFrequency] = useState('Every 30 days');
  const [quantity, setQuantity] = useState(1);
  const [address, setAddress] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    address: user?.address || '',
    city: user?.city || '',
    pin: user?.pin || '',
  });
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completedBill, setCompletedBill] = useState(null);

  useEffect(() => {
    let active = true;
    const loadPlans = async () => {
      try {
        let d;
        if (isSupabaseConfigured()) {
          d = await invokeEdgeFunction('catalog/subscriptions/plans', { method: 'GET' });
        } else {
          const r = await fetch('/api/subscriptions/plans', { credentials: 'include' });
          d = await r.json();
        }
        if (!active || !d) return;
        const list = d.plans || [];
        setPlans(list);
        setPaymentInfo(
          d.paymentIntegration ||
            (d.provider ? { provider: d.provider, active: d.provider === 'razorpay' } : null)
        );
        if (list.length > 0) setPlanId(String(list[0].id));
      } catch {
        // leave empty safely
      }
    };
    loadPlans();
    return () => {
      active = false;
    };
  }, []);

  if (!product) return null;

  const selectedPlan = plans.find((p) => String(p.id) === String(planId)) || plans[0];
  const unitPrice = Number(product.discountPrice || product.price || 199);
  const gross = Number((unitPrice * quantity).toFixed(2));
  const discountPct = Number(selectedPlan?.discount_percent || 0);
  const discountAmt = Number(((gross * discountPct) / 100).toFixed(2));
  const subtotal = Number((gross - discountAmt).toFixed(2));
  const gst = Number((subtotal * 0.05).toFixed(2));
  const cycleTotal = Number((subtotal + gst).toFixed(2));

  const downloadSubscriptionBill = (bill) => {
    if (!bill) return;
    const lines = [
      'BLENDSY — SUBSCRIPTION PAYMENT BILL',
      `Bill No: ${bill.billNumber}`,
      `Subscription ID: ${bill.subscriptionId}`,
      ...(bill.razorpayPaymentId ? [`Razorpay Payment ID: ${bill.razorpayPaymentId}`] : []),
      `Date: ${new Date(bill.issuedAt || Date.now()).toLocaleString('en-IN')}`,
      '----------------------------------------',
      `Product: ${bill.productName}`,
      `Plan: ${bill.planName} (${bill.frequency})`,
      `Quantity: ${bill.quantity} × ₹${Number(bill.unitPrice || 0).toFixed(2)} = ₹${Number(bill.gross || 0).toFixed(2)}`,
      `Plan Discount (${bill.discountPercent}%): -₹${Number(bill.discountAmount || 0).toFixed(2)}`,
      `GST (5%): ₹${Number(bill.gstTax || 0).toFixed(2)}`,
      `Shipping: Free`,
      `Grand Total: ₹${Number(bill.grandTotal || 0).toFixed(2)}`,
      '----------------------------------------',
      `Payment Method: ${bill.paymentMethod || 'Razorpay'} (${bill.paymentStatus || 'Paid'})`,
      `Next Delivery: ${bill.nextDeliveryDate || ''}`,
      `Delivery Address: ${bill.deliveryAddress || ''}${bill.phone ? ` · Phone: ${bill.phone}` : ''}`,
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blendsy-subscription-bill-${bill.billNumber || 'receipt'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setToast?.('Subscription bill downloaded.');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (!consent) {
      setError('Please confirm your explicit subscription & billing consent.');
      return;
    }
    const addrCheck = validateSubscriptionAddress(address);
    if (addrCheck.error) {
      setError(addrCheck.error);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        productId: product.productId || product.id,
        productName: product.name,
        planId: Number(selectedPlan?.id),
        frequency,
        quantity,
        deliveryAddress: addrCheck.cleaned,
        consentGiven: true,
      };
      let data;
      if (isSupabaseConfigured()) {
        data = await invokeEdgeFunction('checkout-order/subscriptions', {
          method: 'POST',
          body: payload,
        });
      } else {
        const res = await fetch('/api/subscriptions', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not create subscription.');
      }

      const fallbackBill = {
        billNumber: `SUB-${String(data?.subscription?.id || Date.now()).slice(0, 8).toUpperCase()}`,
        subscriptionId: data?.subscription?.id || '',
        productName: product.name,
        planName: selectedPlan?.name || 'Subscription Plan',
        frequency,
        quantity,
        unitPrice,
        gross,
        discountPercent: discountPct,
        discountAmount: discountAmt,
        subtotal,
        gstTax: gst,
        shippingFee: 0,
        grandTotal: cycleTotal,
        paymentMethod: 'Razorpay',
        paymentStatus: data?.requiresOnlinePayment ? 'Pending' : 'pending_razorpay',
        nextBillingDate: data?.subscription?.next_billing_date || '',
        nextDeliveryDate: data?.subscription?.next_delivery_date || '',
        deliveryAddress: addrCheck.cleaned.formatted_address,
        phone: addrCheck.cleaned.phone,
        issuedAt: new Date().toISOString(),
      };

      // Route directly to Razorpay Payment Gateway when live Razorpay order is returned
      if (data?.requiresOnlinePayment && data?.razorpayOrderId && data?.subscription?.id) {
        const rzpRes = await launchSubscriptionRazorpayCheckout({
          subscriptionId: data.subscription.id,
          razorpayOrderId: data.razorpayOrderId,
          amountPaise: data.amountPaise,
          currency: data.currency || 'INR',
          keyId: data.keyId,
          productName: product.name,
          planName: selectedPlan?.name || 'Subscription Plan',
          customer: {
            name: addrCheck.cleaned.name,
            email: user?.email || '',
            phone: addrCheck.cleaned.phone,
          },
          onVerified: (ver) => {
            const paidBill = ver?.billSummary || { ...(data.billSummary || fallbackBill), paymentStatus: 'Paid' };
            setCompletedBill(paidBill);
            setToast?.(`Payment verified! Subscription Bill #${paidBill.billNumber} sent to your notifications.`);
            onCreated?.(ver || data);
          },
          onCancelled: () => {
            setError('Razorpay payment was cancelled. Click Complete Subscription Checkout to retry payment.');
          },
          onError: (payErr) => {
            setError(payErr?.message || 'Razorpay payment failed. Please retry.');
          },
        });
        if (!rzpRes?.verified && !rzpRes?.skipped) {
          return;
        }
        return;
      }

      const finalBill = data?.billSummary || fallbackBill;
      setCompletedBill(finalBill);
      setToast?.(
        `Subscribed to ${product.name} (${selectedPlan?.name}) · Bill #${finalBill.billNumber} sent to notifications.`
      );
      onCreated?.(data);
    } catch (err) {
      setError(err.message || 'Subscription checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(30, 18, 12, 0.56)',
        zIndex: 90,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="form-card"
        style={{ width: '100%', maxWidth: 620, maxHeight: '90vh', overflowY: 'auto', margin: 0, position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <span className="eyebrow">MY PANTRY SUBSCRIPTION</span>
            <h2 style={{ margin: '2px 0 0', fontSize: 21 }}>Subscribe to {product.name}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!user && (
          <div className="security-banner" style={{ marginBottom: 14 }}>
            <ShieldCheck size={16} />
            <span>Sign in to activate a persistent pantry subscription linked to your Blendsy account.</span>
          </div>
        )}

        {completedBill ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="subscription-bill-summary">
            <div className="security-banner" style={{ margin: 0 }}>
              <Check size={18} />
              <span>
                <b>Subscription Activated &amp; Bill Generated!</b> A copy of Bill{' '}
                <b>#{completedBill.billNumber}</b> has been sent to your Notification Bell.
              </span>
            </div>

            <div style={{ background: '#faf6f0', border: '1px solid #eadfd1', borderRadius: 10, padding: 16, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, paddingBottom: 8, borderBottom: '1px solid #e2d6c7' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{completedBill.productName}</div>
                  <div className="muted tiny">{completedBill.planName} · {completedBill.frequency}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700 }}>#{completedBill.billNumber}</div>
                  <div className="muted tiny">{completedBill.paymentMethod} ({completedBill.paymentStatus})</div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>Base price ({completedBill.quantity} × {money(completedBill.unitPrice)})</span>
                <span>{money(completedBill.gross)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#1f6f4a' }}>
                <span>{completedBill.planName} discount ({completedBill.discountPercent}%)</span>
                <span>−{money(completedBill.discountAmount)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>GST (5%)</span>
                <span>{money(completedBill.gstTax)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span>Subscriber Shipping</span>
                <span>Free</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 15, borderTop: '1px solid #e2d6c7', paddingTop: 8 }}>
                <span>Grand Total</span>
                <span>{money(completedBill.grandTotal)}</span>
              </div>
              {completedBill.razorpayPaymentId && (
                <div className="muted tiny" style={{ marginTop: 8 }}>
                  Razorpay Payment ID: <b>{completedBill.razorpayPaymentId}</b>
                </div>
              )}
              <div className="muted tiny" style={{ marginTop: 6 }}>
                Delivering to: {completedBill.deliveryAddress}
                {completedBill.phone ? ` · Phone: ${completedBill.phone}` : ''}
                {completedBill.nextDeliveryDate ? ` · Next delivery: ${completedBill.nextDeliveryDate}` : ''}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
              {String(completedBill.paymentStatus || '').toLowerCase() === 'paid' && (
                <button type="button" className="btn light" onClick={() => downloadSubscriptionBill(completedBill)}>
                  <Download size={15} /> Download Invoice
                </button>
              )}
              <button type="button" className="btn primary" onClick={onClose} data-testid="subscription-bill-done">
                <Check size={15} /> View My Subscriptions
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Plan selector */}
          <div>
            <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 8 }}>
              Choose Subscription Duration
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 8 }}>
              {plans.map((p) => {
                const active = String(p.id) === String(planId);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPlanId(String(p.id))}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: active ? '2px solid #B64B35' : '1px solid #e2d8cc',
                      background: active ? '#fff6f2' : '#fff',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#29201D' }}>{p.name}</div>
                    <div style={{ fontSize: 12, color: '#1f6f4a', fontWeight: 600 }}>Save {p.discount_percent}%</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label>Delivery Frequency</label>
              <select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Quantity (packs per cycle)</label>
              <input
                type="number"
                min={1}
                max={20}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="field">
              <label>Recipient Name</label>
              <input
                value={address.name}
                onChange={(e) => setAddress({ ...address, name: e.target.value })}
                placeholder="Full name"
                required
              />
            </div>
            <div className="field">
              <label>Phone</label>
              <input
                value={address.phone}
                onChange={(e) => setAddress({ ...address, phone: e.target.value })}
                placeholder="+91 ..."
              />
            </div>
            <div className="field wide">
              <label>Delivery Address *</label>
              <input
                value={address.address}
                onChange={(e) => setAddress({ ...address, address: e.target.value })}
                placeholder="Street, apartment, landmark"
                required
              />
            </div>
            <div className="field">
              <label>City</label>
              <input value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} placeholder="City" />
            </div>
            <div className="field">
              <label>PIN Code</label>
              <input value={address.pin} onChange={(e) => setAddress({ ...address, pin: e.target.value })} placeholder="PIN" />
            </div>
          </div>

          {/* Pricing Breakdown */}
          <div style={{ background: '#faf6f0', border: '1px solid #eadfd1', borderRadius: 10, padding: 14, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>Base price ({quantity} × {money(unitPrice)})</span>
              <span>{money(gross)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#1f6f4a' }}>
              <span>{selectedPlan?.name || 'Plan'} discount ({discountPct}%)</span>
              <span>−{money(discountAmt)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span>GST (5%) · Free subscriber shipping</span>
              <span>{money(gst)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 15, borderTop: '1px solid #e2d6c7', paddingTop: 8 }}>
              <span>Total per cycle</span>
              <span>{money(cycleTotal)}</span>
            </div>
          </div>

          {paymentInfo?.notice && (
            <div style={{ fontSize: 12, color: '#6b5344', background: '#fff8ee', border: '1px solid #ecdcc4', padding: '8px 12px', borderRadius: 8 }}>
              {paymentInfo.notice}
            </div>
          )}

          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              style={{ marginTop: 2, accentColor: '#B64B35' }}
            />
            <span>
              I explicitly consent to this <strong>{selectedPlan?.name}</strong> delivery plan ({frequency}) and understand I can pause, skip, modify, or cancel anytime before the next billing date.
            </span>
          </label>

          {error && <div className="auth-error">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn light" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={submitting} data-testid="complete-subscription-checkout">
              <Check size={15} /> {submitting ? 'Opening Razorpay...' : 'Complete Subscription Checkout'}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

export function MySubscriptionsPanel({ user, refreshKey = 0, onOpenSubscribePicker, setToast, onRequireAuth }) {
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingSub, setEditingSub] = useState(null);

  const load = async () => {
    if (!user) {
      setSubs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        const data = await invokeEdgeFunction('checkout-order/subscriptions', { method: 'GET' });
        setSubs((data?.subscriptions || []).map(normalizeSubscriptionRow));
      } else {
        const res = await fetch('/api/subscriptions/my', { credentials: 'include' });
        const data = await res.json().catch(() => ({}));
        if (res.ok) setSubs((data.subscriptions || []).map(normalizeSubscriptionRow));
      }
    } catch {
      setSubs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user, refreshKey]);

  const mutateSub = async (id, payload, successMsg) => {
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction(`checkout-order/subscriptions/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        const res = await fetch(`/api/subscriptions/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not update subscription.');
      }
      setToast?.(successMsg);
      setEditingSub(null);
      await load();
    } catch (err) {
      setToast?.(err.message);
    }
  };

  if (!user) {
    return (
      <div className="form-card" style={{ textAlign: 'center', padding: 32 }}>
        <RefreshCw size={28} color="#B64B35" style={{ marginBottom: 10 }} />
        <h3>Sign in to manage your Spice Subscriptions</h3>
        <p className="muted" style={{ marginBottom: 16 }}>
          Subscribe to fresh-milled spices from your Pantry with flexible Monthly, 3-Month, 6-Month, or 1-Year plans.
        </p>
        <button type="button" className="btn primary" onClick={onRequireAuth}>
          Sign in / Create Account
        </button>
      </div>
    );
  }

  if (loading) {
    return <div className="form-card" style={{ textAlign: 'center', padding: 28 }}>Loading your subscriptions...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <span className="eyebrow">RECURRING REPLENISHMENT</span>
          <h2 style={{ margin: '2px 0 0' }}>My Subscriptions ({subs.length})</h2>
        </div>
        <button type="button" className="btn primary sm" onClick={onOpenSubscribePicker}>
          <RefreshCw size={14} /> Subscribe to a Product
        </button>
      </div>

      {subs.length === 0 ? (
        <div className="form-card" style={{ textAlign: 'center', padding: 30 }}>
          <p className="muted">You do not have any active pantry subscriptions yet. Click <strong>Subscribe</strong> on any spice in My Pantry to start.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {subs.map((s) => (
            <article key={s.id} className="form-card" style={{ margin: 0, padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <img
                    src={s.product_image || '/products/garam masala.png'}
                    alt={s.product_name}
                    style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', border: '1px solid #eadfd1' }}
                  />
                  <div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: 17 }}>{s.product_name}</h3>
                      <span className={`pantry-status ${s.status === 'Active' ? 'status-in-stock' : s.status === 'Paused' ? 'status-low-stock' : 'status-finished'}`}>
                        {s.status}
                      </span>
                      <span className="pill-badge">{s.plan_name} · {s.discount_percent}% off</span>
                    </div>
                    <div className="muted tiny" style={{ marginTop: 4 }}>
                      ID: {s.id} · Qty: <strong>{s.quantity}</strong> · Frequency: <strong>{s.frequency}</strong> · Cycle Total: <strong>{money(s.cycle_total)}</strong>
                    </div>
                    <div className="muted tiny" style={{ marginTop: 3, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                      <span><Calendar size={12} style={{ verticalAlign: -2 }} /> Next delivery: <strong>{s.next_delivery_date}</strong></span>
                      <span>Next billing: <strong>{s.next_billing_date}</strong></span>
                      <span>Billing mode: <strong>{s.payment_provider === 'razorpay' ? 'Razorpay Mandate' : 'Pay-Per-Cycle'}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Renewal reminder toggle */}
                <button
                  type="button"
                  className="btn light sm"
                  onClick={() => mutateSub(s.id, { reminderEnabled: !s.reminderEnabled }, `Renewal reminders ${s.reminderEnabled ? 'disabled' : 'enabled'}.`)}
                >
                  <Bell size={13} /> Reminders: {s.reminderEnabled ? 'On' : 'Off'}
                </button>
              </div>

              {/* Action Controls */}
              {s.status !== 'Cancelled' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, paddingTop: 12, borderTop: '1px solid #efe7dc' }}>
                  {s.status === 'Active' ? (
                    <button type="button" className="btn light sm" onClick={() => mutateSub(s.id, { action: 'pause' }, 'Subscription paused.')}>
                      <PauseCircle size={14} /> Pause
                    </button>
                  ) : (
                    <button type="button" className="btn primary sm" onClick={() => mutateSub(s.id, { action: 'resume' }, 'Subscription resumed.')}>
                      <PlayCircle size={14} /> Resume
                    </button>
                  )}
                  <button type="button" className="btn light sm" onClick={() => mutateSub(s.id, { action: 'skip' }, 'Next delivery skipped and rescheduled.')}>
                    <SkipForward size={14} /> Skip Next Delivery
                  </button>
                  <button
                    type="button"
                    className="btn light sm"
                    onClick={() =>
                      setEditingSub({
                        id: s.id,
                        quantity: s.quantity,
                        frequency: s.frequency,
                        address: s.deliveryAddress || {},
                      })
                    }
                  >
                    <Edit3 size={14} /> Modify Qty / Frequency / Address
                  </button>
                  <button
                    type="button"
                    className="btn light sm"
                    style={{ color: '#a62b1c' }}
                    onClick={() => mutateSub(s.id, { action: 'cancel' }, 'Subscription cancelled.')}
                  >
                    <XCircle size={14} /> Cancel Subscription
                  </button>
                </div>
              )}

              {/* Inline Editor */}
              {editingSub?.id === s.id && (
                <div style={{ marginTop: 14, padding: 14, background: '#faf6f0', borderRadius: 10, border: '1px solid #eadfd1' }}>
                  <div className="form-grid">
                    <div className="field">
                      <label>Quantity</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={editingSub.quantity}
                        onChange={(e) => setEditingSub({ ...editingSub, quantity: Number(e.target.value) || 1 })}
                      />
                    </div>
                    <div className="field">
                      <label>Delivery Frequency</label>
                      <select
                        value={editingSub.frequency}
                        onChange={(e) => setEditingSub({ ...editingSub, frequency: e.target.value })}
                      >
                        {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </div>
                    <div className="field wide">
                      <label>Delivery Address</label>
                      <input
                        value={editingSub.address.address || ''}
                        onChange={(e) => setEditingSub({ ...editingSub, address: { ...editingSub.address, address: e.target.value } })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn primary sm"
                      onClick={() =>
                        mutateSub(
                          s.id,
                          { quantity: editingSub.quantity, frequency: editingSub.frequency, deliveryAddress: editingSub.address },
                          'Subscription details updated.'
                        )
                      }
                    >
                      Save Changes
                    </button>
                    <button type="button" className="btn light sm" onClick={() => setEditingSub(null)}>Cancel</button>
                  </div>
                </div>
              )}

              {/* Delivery & Order History */}
              {s.deliveries?.length > 0 && (
                <div style={{ marginTop: 12, fontSize: 12.5 }}>
                  <div style={{ fontWeight: 700, marginBottom: 6, color: '#5c4638' }}>Upcoming & Past Deliveries</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {s.deliveries.slice(0, 4).map((d) => (
                      <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: '#fcfaf7', borderRadius: 6, border: '1px solid #f0e7dc' }}>
                        <span><strong>{d.scheduled_date}</strong> · {d.status} {d.order_id ? `(${d.order_id})` : ''}</span>
                        <span>{d.amount > 0 ? money(d.amount) : '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
