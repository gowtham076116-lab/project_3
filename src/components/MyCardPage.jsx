import React, { useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, Download, Plus, Receipt, ShieldCheck, Trash2 } from 'lucide-react';
import { money } from '../data/catalog';
import { getInvoiceSignedUrl } from '../services/storageService';
import {
  fetchSupabaseCustomerOrders,
  invokeEdgeFunction,
  isSupabaseConfigured,
  supabase,
} from '../services/supabaseClient';
import { Empty, Field, PageIntro } from './SharedUI';

function formatBillAddress(addr) {
  if (!addr || typeof addr !== 'object') return '';
  if (addr.formatted_address && !/,\s*,/.test(addr.formatted_address)) {
    return addr.formatted_address;
  }
  return [
    addr.name,
    addr.line1 || addr.address,
    addr.city,
    addr.state,
    addr.pincode || addr.pin,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
}

function isPaidStatus(status) {
  const s = String(status || '').toLowerCase();
  return s === 'paid' || s === 'successful' || s === 'captured' || s === 'confirmed';
}

export function MyCardPage({ methods, setMethods, setToast, user, orders = [], go }) {
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState('Card');
  const [label, setLabel] = useState('');
  const [last4, setLast4] = useState('');
  const [expiry, setExpiry] = useState('');
  const [upiId, setUpiId] = useState('');
  const [error, setError] = useState('');

  const [billFilter, setBillFilter] = useState('All Bills');
  const [loadingBills, setLoadingBills] = useState(false);
  const [dbOrders, setDbOrders] = useState([]);
  const [dbPayments, setDbPayments] = useState([]);
  const [dbSubscriptions, setDbSubscriptions] = useState([]);

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured() || !supabase) return undefined;
    let active = true;
    setLoadingBills(true);

    Promise.all([
      fetchSupabaseCustomerOrders().catch(() => []),
      Promise.resolve(
        supabase
          .from('payments')
          .select('order_id, razorpay_payment_id, razorpay_order_id, status, provider, amount_paise, updated_at')
          .eq('user_id', user.id)
      )
        .then(({ data }) => (Array.isArray(data) ? data : []))
        .catch(() => []),
      invokeEdgeFunction('checkout-order/subscriptions', { method: 'GET' })
        .then((res) => (Array.isArray(res?.subscriptions) ? res.subscriptions : []))
        .catch(() => []),
    ])
      .then(([ordRows, payRows, subRows]) => {
        if (!active) return;
        setDbOrders(Array.isArray(ordRows) ? ordRows : []);
        setDbPayments(Array.isArray(payRows) ? payRows : []);
        setDbSubscriptions(Array.isArray(subRows) ? subRows : []);
      })
      .finally(() => {
        if (active) setLoadingBills(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  const paymentByOrderId = useMemo(() => {
    const map = new Map();
    for (const p of dbPayments) {
      if (p?.order_id) map.set(p.order_id, p);
    }
    return map;
  }, [dbPayments]);

  const allBills = useMemo(() => {
    const list = [];

    // 1. Order bills (prefer live Supabase orders; merge with any local prop orders)
    const seenOrderIds = new Set();
    const orderSource = dbOrders.length > 0 ? dbOrders : orders;
    for (const o of orderSource) {
      if (!o?.id || seenOrderIds.has(o.id)) continue;
      seenOrderIds.add(o.id);
      const payRec = paymentByOrderId.get(o.id);
      const rawItems = Array.isArray(o.order_items) ? o.order_items : Array.isArray(o.items) ? o.items : [];
      const items = rawItems.map((it) => ({
        name: it.name || 'Blendsy Product',
        unit: it.unit || '100 g',
        qty: Number(it.qty || 1),
        unitPrice: Number(it.unit_price ?? it.price ?? 0),
        lineTotal: Number(
          it.line_total ?? Number(it.unit_price ?? it.price ?? 0) * Number(it.qty || 1)
        ),
      }));
      const subtotal =
        Number(o.subtotal || 0) > 0
          ? Number(o.subtotal)
          : items.reduce((s, it) => s + it.lineTotal, 0);
      const discount = Number(o.discount || 0);
      const gstTax =
        o.gst_tax !== undefined && o.gst_tax !== null
          ? Number(o.gst_tax)
          : o.gstTax !== undefined && o.gstTax !== null
            ? Number(o.gstTax)
            : Math.max(0, Number(((subtotal - discount) * 0.05).toFixed(2)));
      const shippingFee = Number(o.delivery_fee ?? o.deliveryFee ?? 0);
      const grandTotal = Number(o.total || 0);
      const deliveryObj = o.delivery_address || o.delivery || {};
      const paymentStatus = o.payment_status || o.paymentStatus || payRec?.status || 'Pending';
      const createdAt = o.created_at || o.date || new Date().toISOString();

      list.push({
        id: `ord-${o.id}`,
        billNumber: o.id,
        kind: 'Order Bill',
        createdAt,
        dateLabel: o.created_at
          ? new Date(o.created_at).toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : o.date || '',
        items,
        subtotal: Number(subtotal.toFixed(2)),
        discount: Number(discount.toFixed(2)),
        couponCode: o.coupon_code || o.couponCode || '',
        gstTax: Number(gstTax.toFixed(2)),
        shippingFee: Number(shippingFee.toFixed(2)),
        grandTotal: Number(grandTotal.toFixed(2)),
        paymentMethod: o.payment_method || o.paymentMethod || (payRec?.provider === 'razorpay' ? 'Razorpay' : payRec?.provider) || 'Razorpay',
        paymentStatus,
        fulfilmentStatus: o.fulfilment_status || o.deliveryStatus || o.status || 'Order Placed',
        razorpayPaymentId: payRec?.razorpay_payment_id || '',
        billingAddress: formatBillAddress(deliveryObj),
        phone: deliveryObj.phone || o.customer_phone || '',
        invoiceStoragePath: o.invoice_storage_path || o.invoiceStoragePath || '',
      });
    }

    // 2. Subscription bills
    for (const s of dbSubscriptions) {
      if (!s?.id) continue;
      const qty = Number(s.quantity || 1);
      const unitPrice = Number(s.unit_price || 0);
      const gross = Number((unitPrice * qty).toFixed(2));
      const discountPct = Number(s.discount_percent || 0);
      const discount = Number(((gross * discountPct) / 100).toFixed(2));
      const subtotal = Number((gross - discount).toFixed(2));
      const gstTax = Number((subtotal * 0.05).toFixed(2));
      const grandTotal = Number(s.cycle_total || (subtotal + gstTax).toFixed(2));
      const deliveries = Array.isArray(s.subscription_deliveries) ? s.subscription_deliveries : [];
      const latestDel = deliveries[0];
      const paidMatch = String(latestDel?.note || '').match(/pay_[A-Za-z0-9]+/);
      const paymentStatus =
        latestDel?.status === 'Paid'
          ? 'Paid'
          : s.status === 'Cancelled'
            ? 'Cancelled'
            : s.payment_provider === 'razorpay'
              ? 'Paid'
              : 'pending_razorpay';
      const billNumber = `SUB-${String(s.id).slice(0, 8).toUpperCase()}`;
      const addrObj = s.delivery_address || {};

      list.push({
        id: `sub-${s.id}`,
        billNumber,
        kind: 'Subscription Bill',
        createdAt: s.created_at || new Date().toISOString(),
        dateLabel: s.created_at
          ? new Date(s.created_at).toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
        items: [
          {
            name: `${s.product_name} (${s.plan_name})`,
            unit: s.frequency || 'Every 30 days',
            qty,
            unitPrice,
            lineTotal: gross,
          },
        ],
        subtotal: gross,
        discount,
        couponCode: discountPct > 0 ? `${discountPct}% Plan` : '',
        gstTax,
        shippingFee: 0,
        grandTotal,
        paymentMethod: 'Razorpay Subscription',
        paymentStatus,
        fulfilmentStatus: s.status || 'Active',
        razorpayPaymentId: paidMatch ? paidMatch[0] : '',
        billingAddress: formatBillAddress(addrObj),
        phone: addrObj.phone || '',
        nextDeliveryDate: s.next_delivery_date || '',
        invoiceStoragePath: '',
      });
    }

    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [dbOrders, orders, dbSubscriptions, paymentByOrderId]);

  const filteredBills = useMemo(() => {
    if (billFilter === 'Order Bills') return allBills.filter((b) => b.kind === 'Order Bill');
    if (billFilter === 'Subscription Bills') return allBills.filter((b) => b.kind === 'Subscription Bill');
    if (billFilter === 'Paid') return allBills.filter((b) => isPaidStatus(b.paymentStatus));
    if (billFilter === 'Pending / COD') return allBills.filter((b) => !isPaidStatus(b.paymentStatus) && !/cancel|refund/i.test(String(b.paymentStatus)));
    return allBills;
  }, [allBills, billFilter]);

  const billingSummary = useMemo(() => {
    let totalPaid = 0;
    let totalPending = 0;
    for (const b of allBills) {
      if (/cancel|refund/i.test(String(b.paymentStatus))) continue;
      if (isPaidStatus(b.paymentStatus)) totalPaid += b.grandTotal;
      else totalPending += b.grandTotal;
    }
    return {
      totalCount: allBills.length,
      totalPaid: Number(totalPaid.toFixed(2)),
      totalPending: Number(totalPending.toFixed(2)),
    };
  }, [allBills]);

  const downloadBill = async (bill) => {
    if (bill.invoiceStoragePath) {
      try {
        const signed = await getInvoiceSignedUrl(bill.invoiceStoragePath, 3600);
        if (signed) {
          window.open(signed, '_blank', 'noopener,noreferrer');
          setToast?.('GST invoice PDF opened.');
          return;
        }
      } catch {
        // Fallback to downloadable itemized receipt
      }
    }
    const lines = [
      `BLENDSY — ${bill.kind.toUpperCase()}`,
      `Bill / Order ID: ${bill.billNumber}`,
      `Date: ${bill.dateLabel}`,
      `Payment Method: ${bill.paymentMethod}`,
      `Payment Status: ${bill.paymentStatus}`,
      ...(bill.razorpayPaymentId ? [`Razorpay Payment ID: ${bill.razorpayPaymentId}`] : []),
      `Status: ${bill.fulfilmentStatus}`,
      '----------------------------------------',
      ...bill.items.map(
        (it) => `${it.name} (${it.unit}) · ${it.qty} × ₹${it.unitPrice.toFixed(2)} = ₹${it.lineTotal.toFixed(2)}`
      ),
      '----------------------------------------',
      `Subtotal: ₹${bill.subtotal.toFixed(2)}`,
      ...(bill.discount > 0 ? [`Discount ${bill.couponCode ? `(${bill.couponCode})` : ''}: -₹${bill.discount.toFixed(2)}`] : []),
      `GST (5%): ₹${bill.gstTax.toFixed(2)}`,
      `Shipping Fee: ${bill.shippingFee === 0 ? 'Free' : `₹${bill.shippingFee.toFixed(2)}`}`,
      `Grand Total: ₹${bill.grandTotal.toFixed(2)}`,
      '----------------------------------------',
      ...(bill.billingAddress ? [`Billing / Delivery Address: ${bill.billingAddress}${bill.phone ? ` · Phone: ${bill.phone}` : ''}`] : []),
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blendsy-bill-${bill.billNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setToast?.(`Downloaded bill ${bill.billNumber}.`);
  };

  const persistMethods = (next) => {
    setMethods(next);
    localStorage.setItem('blendsy-payment-methods', JSON.stringify(next));
    if (user?.id) {
      localStorage.setItem(`blendsy-payment-methods-${user.id}`, JSON.stringify(next));
    }
  };

  const saveMethod = (e) => {
    e.preventDefault();
    setError('');
    if (type === 'Card') {
      if (!label.trim() || !/^\d{4}$/.test(last4.trim()) || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry.trim())) {
        setError('Enter cardholder label, last 4 digits only, and valid MM/YY expiry.');
        return;
      }
      const next = [
        ...methods,
        {
          id: 'pm-' + Date.now(),
          type: 'Card',
          label: label.trim(),
          masked: `•••• •••• •••• ${last4.trim()}`,
          expiry: expiry.trim(),
          status: 'Masked Card Token',
          isDefault: methods.length === 0,
        },
      ];
      persistMethods(next);
      setToast('Masked card reference saved (no raw card number or CVV stored).');
    } else {
      if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId.trim())) {
        setError('Enter a valid UPI ID (e.g. name@upi).');
        return;
      }
      const next = [
        ...methods,
        {
          id: 'pm-' + Date.now(),
          type: 'UPI',
          label: 'UPI Handle',
          masked: upiId.trim(),
          status: 'Verified UPI Reference',
          isDefault: methods.length === 0,
        },
      ];
      persistMethods(next);
      setToast('UPI payment method saved.');
    }
    setAdding(false);
    setLabel('');
    setLast4('');
    setExpiry('');
    setUpiId('');
  };

  const setDefault = (id) => {
    const next = methods.map((m) => ({ ...m, isDefault: m.id === id }));
    persistMethods(next);
    setToast('Default payment method updated.');
  };

  const removeMethod = (id) => {
    let filtered = methods.filter((m) => m.id !== id);
    if (filtered.length > 0 && !filtered.some((m) => m.isDefault)) {
      filtered = filtered.map((m, idx) => (idx === 0 ? { ...m, isDefault: true } : m));
    }
    persistMethods(filtered);
    setToast('Payment method removed.');
  };

  return (
    <>
      <PageIntro
        eyebrow="PAYMENTS & BILLING"
        title="Payment Bills & Saved Methods"
        desc="View every itemized order and subscription bill you have paid or placed, download receipts, and manage saved payment references."
        action={
          <button type="button" className="btn primary" onClick={() => setAdding((a) => !a)}>
            <Plus size={16} /> Add payment method
          </button>
        }
      />

      {/* ==================== SECTION 1: ALL PAYMENT BILLS & BILLING DETAILS ==================== */}
      <div
        data-testid="payment-bills-section"
        style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 28 }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
          }}
        >
          <div className="form-card" style={{ margin: 0, padding: '14px 16px' }}>
            <span className="muted tiny">TOTAL BILLS</span>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="num-tabular">
              {billingSummary.totalCount}
            </div>
          </div>
          <div className="form-card" style={{ margin: 0, padding: '14px 16px' }}>
            <span className="muted tiny">TOTAL PAID</span>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: '#1f6f4a' }} className="num-tabular">
              {money(billingSummary.totalPaid)}
            </div>
          </div>
          <div className="form-card" style={{ margin: 0, padding: '14px 16px' }}>
            <span className="muted tiny">PENDING / COD</span>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="num-tabular">
              {money(billingSummary.totalPending)}
            </div>
          </div>
        </div>

        <div className="chips" style={{ marginTop: 4, marginBottom: 4 }}>
          {['All Bills', 'Order Bills', 'Subscription Bills', 'Paid', 'Pending / COD'].map((t) => (
            <button
              key={t}
              type="button"
              className={billFilter === t ? 'chip active' : 'chip'}
              onClick={() => setBillFilter(t)}
            >
              {t}
            </button>
          ))}
        </div>

        {loadingBills && allBills.length === 0 ? (
          <div className="form-card" style={{ textAlign: 'center', padding: 28 }}>
            Loading your payment bills...
          </div>
        ) : filteredBills.length === 0 ? (
          <Empty
            title="No payment bills yet"
            desc="Once you place an order or activate a subscription, every itemized payment bill will appear here."
            action="Explore spices"
            onAction={() => go?.('Explore')}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="payment-bills-list">
            {filteredBills.map((bill) => (
              <article
                key={bill.id}
                className="form-card"
                style={{ margin: 0, maxWidth: '100%', padding: 18 }}
                data-testid={`bill-card-${bill.billNumber}`}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: 10,
                    paddingBottom: 12,
                    borderBottom: '1px solid var(--border, #e7ded0)',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Receipt size={16} />
                      <b className="num-tabular" style={{ fontSize: 15 }}>
                        {bill.billNumber}
                      </b>
                      <span className="pill-badge">{bill.kind}</span>
                      <span className="pill-badge">{bill.paymentStatus}</span>
                    </div>
                    <div className="muted tiny" style={{ marginTop: 4 }}>
                      {bill.dateLabel} · {bill.paymentMethod}
                      {bill.razorpayPaymentId ? ` · Txn: ${bill.razorpayPaymentId}` : ''} · Status: {bill.fulfilmentStatus}
                    </div>
                  </div>
                  {isPaidStatus(bill.paymentStatus) && (
                    <button
                      type="button"
                      className="btn light sm"
                      onClick={() => downloadBill(bill)}
                    >
                      <Download size={14} /> Download Invoice
                    </button>
                  )}
                </div>

                {/* Itemized items */}
                <div style={{ padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {bill.items.map((it, idx) => (
                    <div
                      key={idx}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, fontSize: 13.5 }}
                    >
                      <span>
                        <b>{it.name}</b>{' '}
                        <span className="muted tiny num-tabular">
                          ({it.unit}) · {it.qty} × {money(it.unitPrice)}
                        </span>
                      </span>
                      <b className="num-tabular">{money(it.lineTotal)}</b>
                    </div>
                  ))}
                </div>

                {/* Full Billing Summary */}
                <div style={{ paddingTop: 10, borderTop: '1px solid var(--border, #efe6da)' }}>
                  <div className="summary-line num-tabular">
                    <span>Subtotal</span>
                    <b>{money(bill.subtotal)}</b>
                  </div>
                  {bill.discount > 0 && (
                    <div className="summary-line num-tabular">
                      <span>Discount {bill.couponCode ? `(${bill.couponCode})` : ''}</span>
                      <b>−{money(bill.discount)}</b>
                    </div>
                  )}
                  <div className="summary-line num-tabular">
                    <span>GST (5%)</span>
                    <b>{money(bill.gstTax)}</b>
                  </div>
                  <div className="summary-line num-tabular">
                    <span>Shipping Fee</span>
                    <b>{bill.shippingFee === 0 ? 'Free' : money(bill.shippingFee)}</b>
                  </div>
                  <div className="summary-total num-tabular" style={{ marginTop: 6 }}>
                    <span>Grand Total</span>
                    <b>{money(bill.grandTotal)}</b>
                  </div>
                </div>

                {bill.billingAddress && (
                  <p className="muted tiny" style={{ margin: '10px 0 0' }}>
                    Billing / Delivery Address: {bill.billingAddress}
                    {bill.phone ? ` · Phone: ${bill.phone}` : ''}
                    {bill.nextDeliveryDate ? ` · Next delivery: ${bill.nextDeliveryDate}` : ''}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {/* ==================== SECTION 2: SAVED PAYMENT METHODS ==================== */}
      <div className="security-banner">
        <ShieldCheck size={18} />
        <span>
          Secured by Razorpay: Only masked last-4 card digits or UPI handles are saved locally. Raw
          card numbers and CVVs are never stored.
        </span>
      </div>

      {adding && (
        <form className="form-card" style={{ marginBottom: 24 }} onSubmit={saveMethod}>
          <div className="chips" style={{ marginTop: 0, marginBottom: 16 }}>
            {['Card', 'UPI'].map((t) => (
              <button
                type="button"
                key={t}
                className={type === t ? 'chip active' : 'chip'}
                onClick={() => setType(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {type === 'Card' ? (
            <div className="form-grid">
              <Field
                label="Cardholder / nickname *"
                placeholder="e.g. HDFC Personal"
                value={label}
                onChange={setLabel}
              />
              <Field
                label="Last 4 digits only *"
                placeholder="4242"
                value={last4}
                onChange={setLast4}
              />
              <Field
                label="Expiry (MM/YY) *"
                placeholder="08/28"
                value={expiry}
                onChange={setExpiry}
              />
            </div>
          ) : (
            <div className="form-grid">
              <Field
                label="UPI ID *"
                placeholder="yourname@okaxis"
                value={upiId}
                onChange={setUpiId}
              />
            </div>
          )}
          {error && <div className="auth-error">{error}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn primary">
              Save reference
            </button>
            <button type="button" className="btn light" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {methods.length > 0 && (
        <div className="cards-list">
          {methods.map((m) => (
            <article className={`pay-method-card ${m.isDefault ? 'is-default' : ''}`} key={m.id}>
              <div className="pay-method-icon">
                <CreditCard size={22} />
              </div>
              <div className="pay-method-info">
                <div className="pay-method-top">
                  <b>{m.label}</b>
                  {m.isDefault && <span className="pill-badge">Default</span>}
                </div>
                <div className="num-tabular">{m.masked}</div>
                <span className="muted tiny">
                  {m.type}
                  {m.expiry ? ` · Exp ${m.expiry}` : ''} · {m.status}
                </span>
              </div>
              <div className="pay-method-actions">
                {!m.isDefault && (
                  <button type="button" className="btn light sm" onClick={() => setDefault(m.id)}>
                    <Check size={14} /> Set default
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove payment method"
                  onClick={() => removeMethod(m.id)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
