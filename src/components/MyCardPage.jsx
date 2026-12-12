import React, { useState } from 'react';
import { Check, CreditCard, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Empty, Field, PageIntro } from './SharedUI';

export function MyCardPage({ methods, setMethods, setToast, user }) {
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState('Card');
  const [label, setLabel] = useState('');
  const [last4, setLast4] = useState('');
  const [expiry, setExpiry] = useState('');
  const [upiId, setUpiId] = useState('');
  const [error, setError] = useState('');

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
          status: 'Demo Sandbox Token',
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
          status: 'Demo Sandbox Verified',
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
        eyebrow="PAYMENT METHODS"
        title="My Card & Saved Payments"
        desc="Manage masked payment references for faster checkout. Raw card numbers and CVVs are never stored."
        action={
          <button type="button" className="btn primary" onClick={() => setAdding((a) => !a)}>
            <Plus size={16} /> Add payment method
          </button>
        }
      />

      <div className="security-banner">
        <ShieldCheck size={18} />
        <span>
          Sandbox mode: Only masked last-4 digits or UPI handles are saved locally. Live
          tokenization requires a payment provider (Razorpay / Stripe).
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

      {methods.length === 0 ? (
        <Empty
          title="No saved payment methods"
          desc="Add a masked card reference or UPI ID for quicker demo checkout."
          action="Add payment method"
          onAction={() => setAdding(true)}
        />
      ) : (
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
