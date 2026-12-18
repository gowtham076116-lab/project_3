import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Heart,
  ImagePlus,
  MapPin,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Tag,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { money } from '../data/catalog';
import { buildOrderInvoicePath } from '../lib/storagePaths';
import { getInvoiceSignedUrl } from '../services/storageService';
import { triggerSheetsSync } from '../services/sheetsSyncService';
import { invokeEdgeFunction, isSupabaseConfigured } from '../services/supabaseClient';
import { AnimatedIcon, Empty, Field, PageIntro, ProductArt } from './SharedUI';
import { MobileOtpVerifier } from './MobileOtpVerifier';

export const TRACKING_STAGES = [
  'Order Placed',
  'Payment Confirmed',
  'Order Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better alternative',
  'Delivery taking too long',
  'Changed my mind',
  'Incorrect product or quantity',
  'Other',
];

const RETURN_REASONS = [
  'Damaged or leaked packaging',
  'Wrong spice or pack size delivered',
  'Quality or freshness issue',
  'Missing item from order',
  'Other',
];

const ENABLE_DEV_SIMULATION = import.meta.env.VITE_ENABLE_DEV_SIMULATION === 'true';

const RZP_DEMO_BANKS = [
  { id: 'HDFC', name: 'HDFC Bank', code: 'HDFC' },
  { id: 'ICICI', name: 'ICICI Bank', code: 'ICIC' },
  { id: 'SBI', name: 'SBI', code: 'SBIN' },
  { id: 'AXIS', name: 'Axis Bank', code: 'UTIB' },
  { id: 'KOTAK', name: 'Kotak Mahindra Bank', code: 'KKBK' },
];

const RZP_DEMO_WALLETS = [
  { id: 'phonepe', name: 'PhonePe', tag: 'Instant UPI & Wallet' },
  { id: 'paytm', name: 'Paytm', tag: 'Paytm Balance & Postpaid' },
  { id: 'amazonpay', name: 'Amazon Pay', tag: 'Amazon Pay Balance' },
  { id: 'mobikwik', name: 'Mobikwik', tag: 'SuperCash & Wallet' },
];

function formatCardNumberInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatCardExpiryInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function generateDemoPaymentId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  for (let i = 0; i < 14; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `pay_demo_${suffix}`;
}

function RazorpayShowcaseModal({ session, onSuccess, onFailure, onCancel }) {
  const initialTab = ['upi', 'card', 'netbanking', 'wallet'].includes(session?.preferredMethod)
    ? session.preferredMethod
    : 'upi';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [upiId, setUpiId] = useState('customer@okicici');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState(session?.customerName || '');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');
  const [selectedWallet, setSelectedWallet] = useState('PhonePe');
  const [processing, setProcessing] = useState(false);
  const [processingMsg, setProcessingMsg] = useState('');
  const [formError, setFormError] = useState('');

  if (!session) return null;

  const amountLabel = money(session.total || 0);

  const validateAndGetLabel = () => {
    setFormError('');
    if (activeTab === 'upi') {
      const cleaned = upiId.trim();
      if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(cleaned)) {
        setFormError('Enter a valid UPI ID (e.g., customer@okicici).');
        return null;
      }
      return { method: 'upi', label: `Razorpay - UPI (${cleaned})` };
    }
    if (activeTab === 'card') {
      const digits = cardNumber.replace(/\D/g, '');
      if (digits.length < 13 || digits.length > 16) {
        setFormError('Enter a valid 16-digit card number.');
        return null;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry.trim())) {
        setFormError('Enter a valid expiry date in MM/YY format.');
        return null;
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        setFormError('Enter a valid 3 or 4 digit CVV.');
        return null;
      }
      if (cardHolder.trim().length < 2) {
        setFormError('Enter the cardholder name.');
        return null;
      }
      return { method: 'card', label: `Razorpay - Card (•••• ${digits.slice(-4)})` };
    }
    if (activeTab === 'netbanking') {
      return { method: 'netbanking', label: `Razorpay - NetBanking (${selectedBank})` };
    }
    return { method: 'wallet', label: `Razorpay - Wallet (${selectedWallet})` };
  };

  const handlePay = async (e) => {
    e?.preventDefault?.();
    if (processing) return;
    const validated = validateAndGetLabel();
    if (!validated) return;

    setProcessing(true);
    setProcessingMsg('Contacting Razorpay Test Gateway & verifying payment...');
    try {
      await new Promise((r) => window.setTimeout(r, 1200));
      const paymentId = generateDemoPaymentId();
      const verifyRes = await invokeEdgeFunction('checkout-order/verify-payment', {
        method: 'POST',
        body: {
          razorpay_order_id: session.razorpayOrderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: 'demo_gateway_verified',
          method: validated.method,
          payment_method: validated.label,
        },
      });
      triggerSheetsSync('order_payment_verified');
      onSuccess?.({
        ...verifyRes,
        razorpay_payment_id: paymentId,
        paymentMethodLabel: validated.label,
      });
    } catch (err) {
      setProcessing(false);
      setProcessingMsg('');
      setFormError(err?.message || 'Payment verification failed. Please retry.');
    }
  };

  const handleSimulateFailure = async () => {
    if (processing) return;
    setProcessing(true);
    setProcessingMsg('Simulating gateway decline & releasing stock reservation...');
    try {
      await invokeEdgeFunction('checkout-order/release-payment', {
        method: 'POST',
        body: {
          orderId: session.orderId,
          failed: true,
          reason: 'Simulated payment failure in Razorpay Test Gateway',
        },
      });
      triggerSheetsSync('order_payment_failed');
    } catch {
      // best effort
    } finally {
      setProcessing(false);
      setProcessingMsg('');
      onFailure?.('Payment declined by bank (simulated). Stock reservation released — you can retry anytime.');
    }
  };

  const handleCloseCancel = async () => {
    if (processing) return;
    setProcessing(true);
    setProcessingMsg('Cancelling payment & releasing reservation...');
    try {
      await invokeEdgeFunction('checkout-order/release-payment', {
        method: 'POST',
        body: {
          orderId: session.orderId,
          failed: false,
          reason: 'Customer closed Razorpay checkout modal',
        },
      });
      triggerSheetsSync('order_payment_cancelled');
    } catch {
      // best effort
    } finally {
      setProcessing(false);
      setProcessingMsg('');
      onCancel?.('Payment cancelled. Your cart items are still saved so you can retry.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Razorpay Checkout Gateway"
      data-testid="razorpay-showcase-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(18, 12, 10, 0.68)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          background: '#FFFFFF',
          borderRadius: 14,
          overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.35)',
          color: '#1F1B18',
          fontFamily: 'inherit',
        }}
      >
        {/* Merchant Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #2B1B17 0%, #5B231A 60%, #9E2B25 100%)',
            color: '#FFF9F4',
            padding: '18px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 7,
                  background: 'rgba(255,255,255,0.18)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 15,
                }}
              >
                B
              </span>
              <strong style={{ fontSize: 16, letterSpacing: '0.01em' }}>Blendsy</strong>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: 'rgba(255, 224, 150, 0.22)',
                  color: '#FFE6A8',
                  border: '1px solid rgba(255, 224, 150, 0.35)',
                }}
              >
                Razorpay Test / Demo Gateway
              </span>
            </div>
            <div style={{ fontSize: 12, opacity: 0.85 }}>
              Order #{session.orderId}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <button
              type="button"
              onClick={handleCloseCancel}
              disabled={processing}
              aria-label="Close payment gateway"
              data-testid="rzp-demo-close-btn"
              style={{
                background: 'rgba(255,255,255,0.14)',
                border: 'none',
                color: '#FFF',
                width: 28,
                height: 28,
                borderRadius: 999,
                cursor: processing ? 'not-allowed' : 'pointer',
                fontSize: 16,
                lineHeight: 1,
                marginBottom: 4,
              }}
            >
              ×
            </button>
            <div style={{ fontSize: 20, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              {amountLabel}
            </div>
          </div>
        </div>

        {/* Method Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            borderBottom: '1px solid #ECE6DF',
            background: '#FAF7F3',
          }}
        >
          {[
            ['upi', 'UPI'],
            ['card', 'Card'],
            ['netbanking', 'NetBanking'],
            ['wallet', 'Wallets'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={processing}
              data-testid={`rzp-tab-${id}`}
              onClick={() => {
                setActiveTab(id);
                setFormError('');
              }}
              style={{
                padding: '11px 6px',
                border: 'none',
                borderBottom: activeTab === id ? '2.5px solid #9E2B25' : '2.5px solid transparent',
                background: activeTab === id ? '#FFFFFF' : 'transparent',
                color: activeTab === id ? '#9E2B25' : '#6A5D54',
                fontWeight: activeTab === id ? 700 : 500,
                fontSize: 12.5,
                cursor: processing ? 'not-allowed' : 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ padding: '18px 20px 20px' }}>
          {processing ? (
            <div style={{ textAlign: 'center', padding: '28px 12px' }} data-testid="rzp-demo-processing">
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: '50%',
                  border: '3px solid #F0E4DC',
                  borderTopColor: '#9E2B25',
                  margin: '0 auto 14px',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>
                Processing Payment…
              </div>
              <div style={{ fontSize: 12.5, color: '#6A5D54' }}>{processingMsg}</div>
            </div>
          ) : (
            <form onSubmit={handlePay}>
              {formError && (
                <div
                  data-testid="rzp-demo-error"
                  style={{
                    background: '#FDF2F2',
                    border: '1px solid #F5C2C0',
                    color: '#9E2B25',
                    borderRadius: 8,
                    padding: '9px 12px',
                    fontSize: 12.5,
                    marginBottom: 14,
                  }}
                >
                  {formError}
                </div>
              )}

              {activeTab === 'upi' && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid #E8DFD7',
                      background: '#FCF9F6',
                      marginBottom: 14,
                    }}
                  >
                    {/* Simulated scannable UPI QR */}
                    <svg
                      width="76"
                      height="76"
                      viewBox="0 0 76 76"
                      aria-label="Simulated UPI QR Code"
                      style={{
                        flexShrink: 0,
                        background: '#FFF',
                        borderRadius: 6,
                        padding: 4,
                        border: '1px solid #E2D9D0',
                      }}
                    >
                      <rect x="4" y="4" width="20" height="20" fill="#1F1B18" />
                      <rect x="8" y="8" width="12" height="12" fill="#FFF" />
                      <rect x="11" y="11" width="6" height="6" fill="#1F1B18" />
                      <rect x="52" y="4" width="20" height="20" fill="#1F1B18" />
                      <rect x="56" y="8" width="12" height="12" fill="#FFF" />
                      <rect x="59" y="11" width="6" height="6" fill="#1F1B18" />
                      <rect x="4" y="52" width="20" height="20" fill="#1F1B18" />
                      <rect x="8" y="56" width="12" height="12" fill="#FFF" />
                      <rect x="11" y="59" width="6" height="6" fill="#1F1B18" />
                      <rect x="30" y="6" width="5" height="5" fill="#1F1B18" />
                      <rect x="38" y="12" width="6" height="6" fill="#1F1B18" />
                      <rect x="28" y="24" width="8" height="6" fill="#1F1B18" />
                      <rect x="40" y="28" width="6" height="8" fill="#1F1B18" />
                      <rect x="52" y="32" width="10" height="5" fill="#1F1B18" />
                      <rect x="6" y="32" width="12" height="6" fill="#1F1B18" />
                      <rect x="24" y="40" width="10" height="6" fill="#1F1B18" />
                      <rect x="44" y="44" width="8" height="8" fill="#1F1B18" />
                      <rect x="30" y="56" width="6" height="10" fill="#1F1B18" />
                      <rect x="42" y="60" width="10" height="6" fill="#1F1B18" />
                      <rect x="58" y="52" width="12" height="6" fill="#1F1B18" />
                      <rect x="58" y="62" width="8" height="8" fill="#1F1B18" />
                    </svg>
                    <div style={{ fontSize: 12, lineHeight: 1.45 }}>
                      <div style={{ fontWeight: 700, color: '#1F1B18', marginBottom: 3 }}>
                        Scan QR or Pay via UPI ID
                      </div>
                      <div style={{ color: '#6A5D54' }}>
                        Supports GPay, PhonePe, Paytm &amp; BHIM UPI.
                      </div>
                    </div>
                  </div>

                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                    UPI ID / VPA
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="customer@okicici"
                    data-testid="rzp-upi-input"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid #D6CBC2',
                      fontSize: 14,
                      marginBottom: 14,
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="submit"
                    data-testid="rzp-demo-pay-btn"
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#9E2B25',
                      color: '#FFF',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    Verify &amp; Pay {amountLabel}
                  </button>
                </div>
              )}

              {activeTab === 'card' && (
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                    Card Number
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                    placeholder="4111 1111 1111 1111"
                    data-testid="rzp-card-number"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid #D6CBC2',
                      fontSize: 14,
                      marginBottom: 10,
                      boxSizing: 'border-box',
                    }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                        Expiry (MM/YY)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(formatCardExpiryInput(e.target.value))}
                        placeholder="12/29"
                        data-testid="rzp-card-expiry"
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid #D6CBC2',
                          fontSize: 14,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                        CVV
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="123"
                        data-testid="rzp-card-cvv"
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid #D6CBC2',
                          fontSize: 14,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                    Cardholder Name
                  </label>
                  <input
                    type="text"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    placeholder="Name on card"
                    data-testid="rzp-card-holder"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid #D6CBC2',
                      fontSize: 14,
                      marginBottom: 14,
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="submit"
                    data-testid="rzp-demo-pay-btn"
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#9E2B25',
                      color: '#FFF',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    Pay {amountLabel}
                  </button>
                </div>
              )}

              {activeTab === 'netbanking' && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                    Select Your Bank
                  </div>
                  <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                    {RZP_DEMO_BANKS.map((bank) => (
                      <button
                        key={bank.id}
                        type="button"
                        data-testid={`rzp-bank-${bank.id.toLowerCase()}`}
                        onClick={() => setSelectedBank(bank.name)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: selectedBank === bank.name ? '1.5px solid #9E2B25' : '1px solid #E2D9D0',
                          background: selectedBank === bank.name ? '#FDF5F4' : '#FFF',
                          color: '#1F1B18',
                          cursor: 'pointer',
                          fontSize: 13.5,
                          fontWeight: selectedBank === bank.name ? 700 : 500,
                        }}
                      >
                        <span>{bank.name}</span>
                        <span style={{ fontSize: 11, color: '#7A6C63' }}>{bank.code}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    data-testid="rzp-demo-pay-btn"
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#9E2B25',
                      color: '#FFF',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    Pay via NetBanking ({amountLabel})
                  </button>
                </div>
              )}

              {activeTab === 'wallet' && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                    Select Wallet
                  </div>
                  <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                    {RZP_DEMO_WALLETS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        data-testid={`rzp-wallet-${w.id}`}
                        onClick={() => setSelectedWallet(w.name)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: selectedWallet === w.name ? '1.5px solid #9E2B25' : '1px solid #E2D9D0',
                          background: selectedWallet === w.name ? '#FDF5F4' : '#FFF',
                          color: '#1F1B18',
                          cursor: 'pointer',
                          fontSize: 13.5,
                          fontWeight: selectedWallet === w.name ? 700 : 500,
                        }}
                      >
                        <span>{w.name}</span>
                        <span style={{ fontSize: 11, color: '#7A6C63' }}>{w.tag}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    data-testid="rzp-demo-pay-btn"
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#9E2B25',
                      color: '#FFF',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    Pay via Wallet ({amountLabel})
                  </button>
                </div>
              )}

              {/* Footer Actions: Simulate Failure / Cancel */}
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: '1px solid #ECE6DF',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 11, color: '#7A6C63', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ShieldCheck size={13} /> Secured by Razorpay Flow
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    data-testid="rzp-demo-fail-btn"
                    onClick={handleSimulateFailure}
                    style={{
                      background: 'transparent',
                      border: '1px solid #E2C6C4',
                      color: '#9E2B25',
                      borderRadius: 6,
                      padding: '5px 10px',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    Simulate Payment Failure
                  </button>
                  <button
                    type="button"
                    data-testid="rzp-demo-cancel-btn"
                    onClick={handleCloseCancel}
                    style={{
                      background: 'transparent',
                      border: '1px solid #D6CBC2',
                      color: '#5A4E46',
                      borderRadius: 6,
                      padding: '5px 10px',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function isGibberishText(raw) {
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

function formatCleanAddress(addr) {
  if (!addr) return '';
  if (addr.formatted_address && !/,\s*,/.test(addr.formatted_address)) {
    return addr.formatted_address;
  }
  const parts = [
    addr.name,
    addr.line1 || addr.address,
    addr.city,
    addr.state,
    addr.pincode || addr.pin,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

function resolveRazorpayPreferredMethod(methodName) {
  const low = String(methodName || '').toLowerCase();
  if (low === 'upi' || low.includes('razorpay - upi')) return 'upi';
  if (low.includes('card')) return 'card';
  if (low.includes('net banking') || low.includes('netbanking')) return 'netbanking';
  if (low.includes('wallet')) return 'wallet';
  return undefined;
}

function formatPaymentDisplayLabel(methodName) {
  const m = String(methodName || '').trim();
  if (!m) return 'Razorpay (UPI / Card / NetBanking)';
  if (m === 'Cash on Delivery' || m === 'Bank Transfer / Invoice') return m;
  if (/razorpay/i.test(m)) return m;
  return `Razorpay - ${m}`;
}

export function CartAndCheckout({
  page,
  cart,
  allProducts,
  savedPaymentMethods,
  profile,
  mode,
  updateQty,
  remove,
  moveToWishlist,
  go,
  onSubmitOrder,
  onPaymentVerified,
  onPaymentCancelled,
  setToast,
}) {
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [step, setStep] = useState(1); // 1: Address, 2: Payment, 3: Order Confirmation
  const [deliveryOption, setDeliveryOption] = useState('standard');
  const [paymentMethod, setPaymentMethod] = useState('Razorpay (UPI / Card / NetBanking)');
  const [payOutcome, setPayOutcome] = useState('idle'); // 'idle' | 'initiated' | 'processing' | 'verification' | 'success' | 'pending' | 'failed' | 'cancelled'
  const [submitting, setSubmitting] = useState(false);
  const [lastOrder, setLastOrder] = useState(null);
  const [lastOrderSnapshot, setLastOrderSnapshot] = useState(null);
  const [demoGatewaySession, setDemoGatewaySession] = useState(null);
  const [verifiedDeliveryPhone, setVerifiedDeliveryPhone] = useState(() =>
    profile?.phoneVerified && profile?.phone ? String(profile.phone).replace(/\D/g, '').slice(-10) : ''
  );
  const submittingRef = useRef(false);
  const submittedOrderRef = useRef(false);

  const loadInitialAddresses = () => {
    try {
      const raw = localStorage.getItem('blendsy-saved-addresses');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore storage errors
    }
    if (profile?.address && profile?.city) {
      return [
        {
          id: 'addr-default',
          label: 'Home',
          company: mode === 'B2B' ? 'Blendsy Partner Kitchen' : '',
          gstin: '',
          name: profile?.name || '',
          email: profile?.email || '',
          phone: profile?.phone || '',
          address: profile?.address || '',
          instructions: '',
          city: profile?.city || '',
          state: profile?.state || '',
          pin: profile?.pin || '',
        },
      ];
    }
    return [];
  };

  const [savedAddresses, setSavedAddresses] = useState(loadInitialAddresses);
  const [selectedAddressId, setSelectedAddressId] = useState(() => {
    const initial = loadInitialAddresses();
    return initial[0]?.id || '';
  });
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [showAddressForm, setShowAddressForm] = useState(() => loadInitialAddresses().length === 0);
  const [form, setForm] = useState(() => {
    const initial = loadInitialAddresses();
    if (initial[0]) return { ...initial[0] };
    return {
      label: 'Home',
      company: mode === 'B2B' ? 'Blendsy Partner Kitchen' : '',
      gstin: '',
      name: profile?.name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      address: profile?.address || '',
      billingAddress: '',
      instructions: '',
      city: profile?.city || '',
      state: profile?.state || '',
      pin: profile?.pin || '',
    };
  });
  const [errors, setErrors] = useState({});

  const persistAddresses = (list) => {
    setSavedAddresses(list);
    try {
      localStorage.setItem('blendsy-saved-addresses', JSON.stringify(list));
    } catch {
      // ignore
    }
  };

  const selectSavedAddress = (addr) => {
    setSelectedAddressId(addr.id);
    setForm({ ...addr });
    setErrors({});
    setShowAddressForm(false);
    setEditingAddressId(null);
  };

  const startAddNewAddress = () => {
    setEditingAddressId(null);
    setForm({
      label: savedAddresses.length === 0 ? 'Home' : 'Work',
      company: mode === 'B2B' ? 'Blendsy Partner Kitchen' : '',
      gstin: '',
      name: profile?.name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      address: '',
      billingAddress: '',
      instructions: '',
      city: profile?.city || '',
      state: profile?.state || '',
      pin: '',
    });
    setErrors({});
    setShowAddressForm(true);
  };

  const startEditAddress = (addr) => {
    setEditingAddressId(addr.id);
    setForm({ ...addr });
    setErrors({});
    setShowAddressForm(true);
  };

  const deleteSavedAddress = (id) => {
    const next = savedAddresses.filter((a) => a.id !== id);
    persistAddresses(next);
    if (selectedAddressId === id) {
      if (next[0]) {
        selectSavedAddress(next[0]);
      } else {
        setSelectedAddressId('');
        startAddNewAddress();
      }
    }
  };

  const enrichedCart = cart.map((item) => {
    const live = allProducts?.find((p) => p.id === item.id);
    return { ...item, inStock: live ? live.inStock !== false : item.inStock !== false };
  });
  const unavailableItems = enrichedCart.filter((i) => !i.inStock);
  const availableItems = enrichedCart.filter((i) => i.inStock);

  const pricedItems = availableItems.filter((x) => Number(x.price) > 0);
  const unpricedCount = availableItems.length - pricedItems.length;
  const pricedSubtotal = pricedItems.reduce((s, x) => s + Number(x.price) * x.qty, 0);
  const bulkDiscount =
    mode === 'B2B' && availableItems.reduce((s, x) => s + x.qty, 0) >= 25
      ? Math.round(pricedSubtotal * 0.08)
      : 0;
  const discount =
    (appliedCoupon === 'BLENDSY10' ? Math.round(pricedSubtotal * 0.1) : 0) + bulkDiscount;
  const deliveryFee =
    deliveryOption === 'express' ? 99 : pricedSubtotal >= 499 || pricedSubtotal === 0 ? 0 : 49;
  const taxableAmount = Math.max(0, pricedSubtotal - discount);
  const gstTax = pricedItems.length ? Math.round(taxableAmount * 0.05) : 0;
  const finalPayable = Math.max(
    0,
    taxableAmount + gstTax + (pricedItems.length ? deliveryFee : 0)
  );

  const applyCoupon = () => {
    const code = coupon.trim().toUpperCase();
    if (code === 'BLENDSY10') {
      setAppliedCoupon(code);
      setToast('Coupon BLENDSY10 applied (10% off priced items).');
    } else {
      setToast('Try coupon code BLENDSY10 for 10% off priced items.');
    }
  };

  const validateAddress = () => {
    const e = {};
    const cleanName = String(form.name || '').trim();
    const cleanPhone = String(form.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    const cleanAddress = String(form.address || form.line1 || '').trim();
    const cleanCity = String(form.city || '').trim();
    const cleanState = String(form.state || '').trim();
    const cleanPin = String(form.pin || form.pincode || '').replace(/\D/g, '');

    if (!/[a-zA-Z]{2,}/.test(cleanName) || isGibberishText(cleanName)) {
      e.name = 'Enter a valid full name (at least 2 real letters)';
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      e.phone = 'Enter a valid 10-digit Indian mobile number (starting with 6–9)';
    }
    const streetWords = cleanAddress.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
    if (
      cleanAddress.length < 8 ||
      streetWords.length < 2 ||
      !/[aeiou]/i.test(cleanAddress) ||
      isGibberishText(cleanAddress)
    ) {
      e.address = 'Enter a complete street / house / area address (min 8 chars, at least 2 real words)';
    }
    if (!/[a-zA-Z]{2,}/.test(cleanCity) || isGibberishText(cleanCity)) {
      e.city = 'Enter a valid city name';
    }
    if (!/[a-zA-Z]{2,}/.test(cleanState) || isGibberishText(cleanState)) {
      e.state = 'Enter a valid state name (e.g. Tamil Nadu, Karnataka)';
    }
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      e.pin = 'Enter a valid 6-digit Indian PIN code (e.g. 560038)';
    }
    setErrors(e);
    const firstErr = Object.values(e)[0];
    if (firstErr) {
      setToast?.(firstErr);
      window.setTimeout(() => {
        document.querySelector('.field.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
      return false;
    }
    if (
      cleanName !== form.name ||
      cleanPhone !== form.phone ||
      cleanAddress !== form.address ||
      cleanCity !== form.city ||
      cleanState !== form.state ||
      cleanPin !== form.pin
    ) {
      setForm((prev) => ({
        ...prev,
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        city: cleanCity,
        state: cleanState,
        pin: cleanPin,
      }));
    }
    return true;
  };

  const saveOrUpdateCurrentAddress = () => {
    if (!validateAddress()) return false;
    const cleanPhone = String(form.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    const cleanPin = String(form.pin || '').replace(/\D/g, '');
    const normalized = {
      ...form,
      name: String(form.name || '').trim(),
      address: String(form.address || '').trim(),
      city: String(form.city || '').trim(),
      state: String(form.state || '').trim(),
      label: (form.label || 'Home').trim() || 'Home',
      phone: cleanPhone,
      pin: cleanPin,
    };
    normalized.formatted_address = formatCleanAddress(normalized);
    if (editingAddressId) {
      const next = savedAddresses.map((a) =>
        a.id === editingAddressId ? { ...normalized, id: editingAddressId } : a
      );
      persistAddresses(next);
      setSelectedAddressId(editingAddressId);
      setForm({ ...normalized, id: editingAddressId });
    } else if (showAddressForm || !selectedAddressId) {
      const newId = 'addr-' + Date.now();
      const entry = { ...normalized, id: newId };
      const next = [entry, ...savedAddresses];
      persistAddresses(next);
      setSelectedAddressId(newId);
      setForm(entry);
    }
    setShowAddressForm(false);
    setEditingAddressId(null);
    return true;
  };

  const triggerPayment = (modeOutcome = 'success') => {
    if (
      submittingRef.current ||
      submitting ||
      submittedOrderRef.current ||
      unavailableItems.length > 0 ||
      availableItems.length === 0
    ) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setStep(3);
    setPayOutcome('initiated');
    const isReduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );

    const snapshot = {
      items: availableItems.map((it) => ({ ...it })),
      subtotal: pricedSubtotal,
      discount,
      gstTax,
      deliveryFee: pricedItems.length ? deliveryFee : 0,
      total: finalPayable,
      unpricedCount,
      appliedCoupon,
      delivery: { ...form },
    };

    const finalize = async () => {
      if (modeOutcome === 'failed' || modeOutcome === 'cancelled') {
        submittingRef.current = false;
        setSubmitting(false);
        setPayOutcome(modeOutcome);
        return;
      }
      if (submittedOrderRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }

      const preferredMethod = resolveRazorpayPreferredMethod(paymentMethod);
      const maskedMethod =
        paymentMethod === 'Debit / Credit Card' && savedPaymentMethods?.length
          ? `Razorpay - ${savedPaymentMethods.find((m) => m.isDefault)?.masked || savedPaymentMethods[0].masked}`
          : formatPaymentDisplayLabel(paymentMethod);

      try {
        const order = await Promise.resolve(
          onSubmitOrder({
            delivery: { ...form, formatted_address: formatCleanAddress(form) },
            deliveryOption,
            paymentMethod: maskedMethod,
            preferredMethod,
            paymentState: modeOutcome === 'pending' ? 'To Pay' : 'Confirmed',
            couponCode: appliedCoupon,
            discount,
            gstTax,
            deliveryFee: pricedItems.length ? deliveryFee : 0,
            total: finalPayable,
            unpricedCount,
          })
        );
        if (!order || order.error) {
          throw new Error(order?.error || 'Could not place order.');
        }

        // Client Showcase Mode: open interactive Razorpay Checkout modal when live key is not yet configured
        if (order.demoGateway && order.razorpayOrderId) {
          setStep(2);
          setPayOutcome('idle');
          setDemoGatewaySession({
            orderId: order.id,
            razorpayOrderId: order.razorpayOrderId,
            total: Number(order.total ?? finalPayable),
            preferredMethod: preferredMethod || 'upi',
            customerName: form.name || profile?.name || '',
            order,
            snapshot: { ...snapshot, paymentMethod: maskedMethod },
          });
          return;
        }

        submittedOrderRef.current = true;
        triggerSheetsSync('order_placed');
        setLastOrder(order);
        setLastOrderSnapshot({ ...snapshot, paymentMethod: maskedMethod });
        setPayOutcome(modeOutcome);
      } catch (err) {
        setToast?.(err?.message || 'Could not complete checkout. Please verify your delivery address.');
        setStep(1);
        setPayOutcome('idle');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    };

    if (isReduced) {
      window.setTimeout(finalize, 60);
      return;
    }
    window.setTimeout(() => setPayOutcome('processing'), 200);
    window.setTimeout(() => setPayOutcome('verification'), 450);
    window.setTimeout(finalize, 720);
  };

  if (page === 'Cart') {
    return (
      <>
        <PageIntro
          eyebrow="YOUR SELECTION"
          title="Shopping Cart"
          desc="Review your spices, adjust quantities, apply a coupon or move items to wishlist."
          action={
            <button
              type="button"
              className="btn light"
              onClick={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
            >
              Continue shopping
            </button>
          }
        />

        {unavailableItems.length > 0 && (
          <div className="auth-error" style={{ marginBottom: 16 }}>
            <AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Some items in your cart are currently <b>Out of Stock</b>. Remove them or move them
            to My Wishlist before checkout.
          </div>
        )}

        {enrichedCart.length === 0 ? (
          <Empty
            title="Your cart is taking a little break."
            desc="Find a flavour you love or craft a custom blend and it will show up here."
            action="Explore blends"
            onAction={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
          />
        ) : (
          <div className="cart-layout">
            <div className="cart-list">
              {enrichedCart.map((item) => (
                <div
                  className={`cart-item ${!item.inStock ? 'is-oos' : ''}`}
                  key={`${item.id}-${item.unit || ''}`}
                >
                  <ProductArt product={item} />
                  <div className="cart-item-info">
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <b>{item.name}</b>
                      {!item.inStock && (
                        <span className="pantry-status status-finished">Out of Stock</span>
                      )}
                    </div>
                    <span>
                      {item.kind || (item.custom ? 'Custom Blend' : 'Blendsy')} ·{' '}
                      {item.unit || (item.totalGrams ? `${item.totalGrams} g` : 'Standard')}
                    </span>
                    <strong className="num-tabular">
                      {Number(item.price) > 0
                        ? `${money(item.price)} each`
                        : 'Price pending confirmation'}
                    </strong>
                    <div className="cart-item-actions">
                      <button
                        type="button"
                        className="cart-delete-btn"
                        data-testid={`cart-delete-${item.id}`}
                        aria-label={`Remove ${item.name} from cart`}
                        onClick={() => remove(item.id)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                      <button
                        type="button"
                        className="text-link cart-wishlist-link"
                        onClick={() => moveToWishlist(item)}
                      >
                        <Heart size={13} /> Move to Wishlist
                      </button>
                    </div>
                  </div>
                  <div className="qty-control">
                    <button
                      type="button"
                      aria-label={`Decrease quantity for ${item.name}`}
                      onClick={() => updateQty(item.id, -1)}
                      disabled={!item.inStock}
                    >
                      <Minus size={14} />
                    </button>
                    <b className="num-tabular">{item.qty}</b>
                    <button
                      type="button"
                      aria-label={`Increase quantity for ${item.name}`}
                      onClick={() => updateQty(item.id, 1)}
                      disabled={!item.inStock}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="summary-card">
              <span className="eyebrow">ORDER SUMMARY</span>
              <h3>Price Breakdown</h3>

              <div className="coupon-row">
                <AnimatedIcon src="/animated icon/gift-card.mp4" fallback={Tag} size={24} active />
                <input
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value)}
                  placeholder="Coupon (try BLENDSY10)"
                  aria-label="Discount coupon code"
                />
                <button type="button" className="btn light sm" onClick={applyCoupon}>
                  Apply
                </button>
              </div>

              <div className="summary-line num-tabular">
                <span>Available items</span>
                <b>{availableItems.reduce((s, x) => s + x.qty, 0)}</b>
              </div>
              <div className="summary-line num-tabular">
                <span>Priced subtotal</span>
                <b>{pricedItems.length > 0 ? money(pricedSubtotal) : 'Pending pricing'}</b>
              </div>
              {discount > 0 && (
                <div className="summary-line num-tabular">
                  <span>Discount ({appliedCoupon})</span>
                  <b>−{money(discount)}</b>
                </div>
              )}
              {unpricedCount > 0 && (
                <div className="summary-line warning-line num-tabular">
                  <span>Items awaiting price</span>
                  <b>{unpricedCount}</b>
                </div>
              )}
              <div className="summary-line num-tabular">
                <span>Delivery</span>
                <span>
                  {pricedItems.length
                    ? deliveryFee === 0
                      ? 'Free'
                      : money(deliveryFee)
                    : 'Confirmed at quote'}
                </span>
              </div>
              <div className="summary-total num-tabular">
                <span>Final payable</span>
                <b>{unpricedCount > 0 ? 'Pending confirmation' : money(finalPayable)}</b>
              </div>
              <button
                type="button"
                className="btn primary full"
                disabled={unavailableItems.length > 0 || availableItems.length === 0}
                onClick={() => {
                  submittingRef.current = false;
                  submittedOrderRef.current = false;
                  setStep(1);
                  setPayOutcome('idle');
                  go('Checkout');
                }}
              >
                Proceed to checkout <ArrowRight size={16} />
              </button>
              <small>
                Demo mode: live payment gateway is not connected. Orders are recorded safely in
                sandbox mode.
              </small>
            </div>
          </div>
        )}

        {enrichedCart.length > 0 && (
          <div className="mobile-sticky-cta-bar has-bottom-nav-offset" aria-label="Checkout action">
            <div className="sticky-cta-meta">
              <span className="tiny muted">
                {availableItems.reduce((s, x) => s + x.qty, 0)} items
              </span>
              <b className="num-tabular">
                {pricedItems.length ? money(finalPayable) : 'Quote total'}
              </b>
            </div>
            <button
              type="button"
              className="btn primary"
              style={{ flex: 1 }}
              disabled={unavailableItems.length > 0 || availableItems.length === 0}
              onClick={() => {
                submittingRef.current = false;
                submittedOrderRef.current = false;
                setStep(1);
                setPayOutcome('idle');
                go('Checkout');
              }}
            >
              Proceed to checkout <ArrowRight size={15} />
            </button>
          </div>
        )}
      </>
    );
  }

  const confirmationItems = lastOrderSnapshot?.items || lastOrder?.items || [];

  return (
    <>
      <PageIntro
        eyebrow="SECURE CHECKOUT"
        title="Checkout"
        desc="Three quick steps: delivery address, payment, and order confirmation."
      />

      <div className="checkout-steps num-tabular" aria-label="Checkout progress" data-testid="checkout-steps">
        {[
          { num: 1, label: '1. Address' },
          { num: 2, label: '2. Payment' },
          { num: 3, label: '3. Confirmation' },
        ].map(({ num, label }) => {
          const canJumpBack = num === 1 && step === 2 && !submitting;
          const canAdvanceToPay = num === 2 && step === 1 && !submitting && availableItems.length > 0;
          const clickable = canJumpBack || canAdvanceToPay;
          return (
            <button
              key={label}
              type="button"
              disabled={!clickable}
              onClick={() => {
                if (canJumpBack) {
                  setStep(1);
                } else if (canAdvanceToPay && saveOrUpdateCurrentAddress()) {
                  setPayOutcome('idle');
                  setStep(2);
                }
              }}
              className={`checkout-step ${
                step === num ? 'active' : step > num ? 'done' : ''
              }`}
              style={{
                cursor: clickable ? 'pointer' : 'default',
                fontFamily: 'inherit',
                textAlign: 'center',
              }}
              data-testid={`checkout-step-${num}`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className={step !== 3 ? 'checkout-shell' : ''}>
        <div className={step !== 3 ? 'checkout-main' : ''}>
          {/* ==================== STEP 1 – ADDRESS ==================== */}
          {step === 1 && (
            <div className="form-card" data-testid="checkout-step-address">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  marginBottom: 14,
                }}
              >
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                  <MapPin size={18} />
                  <span>Step 1 · {mode === 'B2B' ? 'Business & Delivery Address' : 'Delivery Address'}</span>
                </h3>
                {savedAddresses.length > 0 && !showAddressForm && (
                  <button
                    type="button"
                    className="btn light sm"
                    onClick={startAddNewAddress}
                    data-testid="checkout-add-address-btn"
                  >
                    <Plus size={14} /> Add new address
                  </button>
                )}
              </div>

              {savedAddresses.length > 0 && (
                <div className="exp-options" style={{ marginBottom: 16 }}>
                  {savedAddresses.map((addr) => {
                    const isSelected = selectedAddressId === addr.id && !showAddressForm;
                    return (
                      <div
                        key={addr.id}
                        className={`exp-option ${isSelected ? 'selected' : ''}`}
                        style={{ alignItems: 'flex-start', cursor: 'pointer' }}
                        onClick={() => selectSavedAddress(addr)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectSavedAddress(addr);
                          }
                        }}
                        data-testid={`saved-address-${addr.id}`}
                      >
                        <MapPin size={18} style={{ marginTop: 2, flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <b>{addr.name}</b>
                            <span className="pill" style={{ fontSize: 11, padding: '2px 8px' }}>
                              {addr.label || 'Saved'}
                            </span>
                          </div>
                          <span style={{ display: 'block', marginTop: 2 }}>
                            {addr.company ? `${addr.company} · ` : ''}
                            {formatCleanAddress({ ...addr, name: '' })}
                          </span>
                          <span className="tiny muted" style={{ display: 'block', marginTop: 2 }}>
                            Phone: {addr.phone}
                            {addr.instructions ? ` · ${addr.instructions}` : ''}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn light sm"
                            aria-label={`Edit address for ${addr.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditAddress(addr);
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          {savedAddresses.length > 1 && (
                            <button
                              type="button"
                              className="btn light sm"
                              aria-label={`Delete address for ${addr.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteSavedAddress(addr.id);
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          {isSelected && <Check size={18} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {showAddressForm && (
                <div style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <b style={{ fontSize: 14 }}>
                      {editingAddressId ? 'Edit Delivery Address' : 'Add Delivery Address'}
                    </b>
                    {savedAddresses.length > 0 && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => {
                          const current = savedAddresses.find((a) => a.id === selectedAddressId) || savedAddresses[0];
                          if (current) selectSavedAddress(current);
                        }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <div className="form-grid">
                    <Field
                      label="Address label"
                      placeholder="Home, Work, Kitchen"
                      value={form.label || ''}
                      onChange={(v) => setForm({ ...form, label: v })}
                    />
                    {mode === 'B2B' && (
                      <>
                        <Field
                          label="Company name"
                          placeholder="Your business name"
                          value={form.company}
                          onChange={(v) => setForm({ ...form, company: v })}
                        />
                        <Field
                          label="GSTIN (optional)"
                          placeholder="29ABCDE1234F1Z5"
                          value={form.gstin}
                          onChange={(v) => setForm({ ...form, gstin: v })}
                        />
                      </>
                    )}
                    <Field
                      label="Full name *"
                      placeholder="Your name"
                      value={form.name}
                      onChange={(v) => {
                        setForm({ ...form, name: v });
                        if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                      }}
                      error={errors.name}
                    />
                    <div className="field">
                      <Field
                        label="Phone number *"
                        type="tel"
                        placeholder="10-digit mobile number"
                        value={form.phone}
                        onChange={(v) => {
                          const digits = String(v || '').replace(/\D/g, '').slice(0, 10);
                          setForm({ ...form, phone: digits });
                          if (errors.phone) setErrors((prev) => ({ ...prev, phone: '' }));
                        }}
                        error={errors.phone}
                      />
                      <MobileOtpVerifier
                        phone={form.phone}
                        verifiedPhone={verifiedDeliveryPhone}
                        isVerified={Boolean(verifiedDeliveryPhone && String(form.phone || '').replace(/\D/g, '').slice(-10) === verifiedDeliveryPhone)}
                        persistToProfile
                        compact
                        setToast={setToast}
                        onVerified={(cleanPhone) => {
                          setVerifiedDeliveryPhone(cleanPhone);
                          setForm((prev) => ({ ...prev, phone: cleanPhone }));
                        }}
                      />
                    </div>
                    <Field
                      label="Email address"
                      type="email"
                      placeholder="you@example.com"
                      value={form.email}
                      onChange={(v) => setForm({ ...form, email: v })}
                    />
                    <Field
                      label="City *"
                      placeholder="City"
                      value={form.city}
                      onChange={(v) => {
                        setForm({ ...form, city: v });
                        if (errors.city) setErrors((prev) => ({ ...prev, city: '' }));
                      }}
                      error={errors.city}
                    />
                    <Field
                      label="State *"
                      placeholder="State (e.g. Tamil Nadu)"
                      value={form.state || ''}
                      onChange={(v) => {
                        setForm({ ...form, state: v });
                        if (errors.state) setErrors((prev) => ({ ...prev, state: '' }));
                      }}
                      error={errors.state}
                    />
                    <Field
                      label="PIN code *"
                      placeholder="6-digit PIN code"
                      value={form.pin}
                      onChange={(v) => {
                        const digits = String(v || '').replace(/\D/g, '').slice(0, 6);
                        setForm({ ...form, pin: digits });
                        if (errors.pin) setErrors((prev) => ({ ...prev, pin: '' }));
                      }}
                      error={errors.pin}
                    />
                    <div className={`field wide ${errors.address ? 'has-error' : ''}`}>
                      <label>Delivery address *</label>
                      <textarea
                        placeholder="House / street / area"
                        rows="2"
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                      />
                      {errors.address && <small className="field-error">{errors.address}</small>}
                    </div>
                    <Field
                      label="Delivery instructions (optional)"
                      placeholder="Gate code, timing, handling notes"
                      value={form.instructions}
                      onChange={(v) => setForm({ ...form, instructions: v })}
                    />
                  </div>
                </div>
              )}

              <h4 style={{ margin: '14px 0 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Truck size={17} />
                <span>Delivery Speed</span>
              </h4>
              <div className="exp-options" style={{ marginBottom: 16 }}>
                <button
                  type="button"
                  className={`exp-option ${deliveryOption === 'standard' ? 'selected' : ''}`}
                  onClick={() => setDeliveryOption('standard')}
                >
                  <Truck size={18} />
                  <div>
                    <b>Standard Delivery (3–5 business days)</b>
                    <span className="num-tabular">
                      {pricedSubtotal >= 499 || pricedSubtotal === 0 ? 'Free' : money(49)}
                    </span>
                  </div>
                  {deliveryOption === 'standard' && <Check size={18} />}
                </button>
                <button
                  type="button"
                  className={`exp-option ${deliveryOption === 'express' ? 'selected' : ''}`}
                  onClick={() => setDeliveryOption('express')}
                >
                  <Truck size={18} />
                  <div>
                    <b>Express Dispatch (1–2 business days)</b>
                    <span className="num-tabular">{money(99)}</span>
                  </div>
                  {deliveryOption === 'express' && <Check size={18} />}
                </button>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn light" onClick={() => go('Cart')}>
                  Back to Cart
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={availableItems.length === 0}
                  data-testid="checkout-continue-payment"
                  onClick={() => {
                    if (saveOrUpdateCurrentAddress()) {
                      setPayOutcome('idle');
                      setStep(2);
                    }
                  }}
                >
                  Continue to Payment <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ==================== STEP 2 – PAYMENT ==================== */}
          {step === 2 && (
            <div className="form-card" data-testid="checkout-step-payment">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  marginBottom: 12,
                }}
              >
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                  <CreditCard size={19} />
                  <span>Step 2 · Payment</span>
                </h3>
              </div>

              {/* Compact Delivering-To Bar */}
              <div
                className="summary-line"
                style={{
                  background: 'var(--warm-cream, #fbf7f0)',
                  padding: '10px 12px',
                  borderRadius: 10,
                  marginBottom: 14,
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 13 }}>
                  <b>Deliver to:</b> {form.company ? `${form.company} · ` : ''}
                  {formatCleanAddress(form)}
                  {form.phone ? ` · Phone: ${form.phone}` : ''}
                </span>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setStep(1)}
                  style={{ flexShrink: 0 }}
                >
                  Change
                </button>
              </div>

              {/* Itemized Order Summary Bill inside Step 2 */}
              <div className="order-items-table" style={{ marginBottom: 14 }}>
                {availableItems.map((it, idx) => (
                  <div className="order-item-row" key={`${it.id}-${idx}`}>
                    <ProductArt product={it} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <b>{it.name}</b>
                      <span className="muted tiny num-tabular" style={{ display: 'block' }}>
                        {it.packageName ? `${it.packageName} (${it.packageSize})` : it.unit || '100 g'} ·{' '}
                        {it.qty} × {Number(it.price) > 0 ? money(it.price) : 'Quote'}
                      </span>
                    </div>
                    <b className="num-tabular" style={{ marginLeft: 'auto', flexShrink: 0 }}>
                      {Number(it.price) > 0 ? money(Number(it.price) * it.qty) : 'Pending quote'}
                    </b>
                  </div>
                ))}
              </div>

              <div className="coupon-row" style={{ marginBottom: 14 }}>
                <AnimatedIcon src="/animated icon/gift-card.mp4" fallback={Tag} size={22} active />
                <input
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value)}
                  placeholder="Apply coupon (try BLENDSY10)"
                  aria-label="Coupon code"
                  data-testid="checkout-coupon-input"
                />
                <button
                  type="button"
                  className="btn light sm"
                  onClick={applyCoupon}
                  data-testid="checkout-coupon-apply"
                >
                  Apply
                </button>
              </div>

              <div className="summary-line num-tabular">
                <span>Subtotal</span>
                <b>{pricedItems.length ? money(pricedSubtotal) : 'Pending quote'}</b>
              </div>
              {discount > 0 && (
                <div className="summary-line num-tabular">
                  <span>Discount {appliedCoupon ? `(${appliedCoupon})` : ''}</span>
                  <b>−{money(discount)}</b>
                </div>
              )}
              {pricedItems.length > 0 && (
                <>
                  <div className="summary-line num-tabular">
                    <span>GST (5%)</span>
                    <b>{money(gstTax)}</b>
                  </div>
                  <div className="summary-line num-tabular">
                    <span>Delivery ({deliveryOption === 'express' ? 'Express' : 'Standard'})</span>
                    <b>{deliveryFee === 0 ? 'Free' : money(deliveryFee)}</b>
                  </div>
                </>
              )}
              <div className="summary-line num-tabular">
                <span>Payment Method</span>
                <b>{formatPaymentDisplayLabel(paymentMethod)}</b>
              </div>
              <div className="summary-total num-tabular" style={{ marginBottom: 16 }}>
                <span>Grand Total</span>
                <b>{unpricedCount > 0 ? 'Pending confirmation' : money(finalPayable)}</b>
              </div>

              <h4 style={{ margin: '0 0 10px' }}>Select Payment Method</h4>
              <div className="exp-options" style={{ marginBottom: 16 }}>
                {[
                  ['Razorpay (UPI / Card / NetBanking)', 'Recommended · Instant UPI, Visa/Mastercard/RuPay & NetBanking'],
                  ['UPI', 'Google Pay, PhonePe, Paytm via Razorpay UPI'],
                  ['Debit / Credit Card', 'Visa, Mastercard, RuPay via Razorpay Card'],
                  ['Net Banking', 'All major Indian banks via Razorpay NetBanking'],
                  ['Wallets', 'Supported mobile wallets via Razorpay'],
                  ...(mode === 'B2B'
                    ? [['Bank Transfer / Invoice', 'NEFT / RTGS / Net-15 B2B invoice']]
                    : [['Cash on Delivery', 'Pay at doorstep when delivered']]),
                ].map(([name, desc]) => (
                  <button
                    type="button"
                    key={name}
                    className={`exp-option ${paymentMethod === name ? 'selected' : ''}`}
                    onClick={() => setPaymentMethod(name)}
                    data-testid={`payment-method-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  >
                    <CreditCard size={18} />
                    <div>
                      <b>{name}</b>
                      <span>{desc}</span>
                    </div>
                    {paymentMethod === name && <Check size={18} />}
                  </button>
                ))}
              </div>

              <p className="muted tiny" style={{ margin: '0 0 14px' }}>
                {import.meta.env.VITE_RAZORPAY_KEY_ID
                  ? 'Secured by Razorpay Checkout — live HMAC-SHA256 verified UPI, Card & NetBanking payments.'
                  : 'Razorpay Checkout (UPI / Card / NetBanking / Wallets) runs in interactive Client Showcase Mode until live Razorpay API keys are configured.'}
              </p>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn light"
                  disabled={submitting}
                  onClick={() => setStep(1)}
                >
                  Back to Address
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={submitting || availableItems.length === 0}
                  data-testid="checkout-confirm-payment"
                  onClick={() => triggerPayment('success')}
                >
                  {submitting ? 'Processing...' : `Confirm Payment (${unpricedCount > 0 ? 'Quote' : money(finalPayable)})`}{' '}
                  <ArrowRight size={16} />
                </button>
              </div>

              {ENABLE_DEV_SIMULATION && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn light sm"
                    disabled={submitting}
                    onClick={() => triggerPayment('pending')}
                  >
                    Simulate pending
                  </button>
                  <button
                    type="button"
                    className="btn light sm"
                    disabled={submitting}
                    onClick={() => triggerPayment('failed')}
                  >
                    Simulate failure
                  </button>
                  <button
                    type="button"
                    className="btn light sm"
                    disabled={submitting}
                    onClick={() => triggerPayment('cancelled')}
                  >
                    Cancel payment
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {step !== 3 && (
          <aside className="summary-card checkout-aside" aria-label="Order summary">
            <span className="eyebrow">ORDER SUMMARY</span>
            <h3>Your Bag ({availableItems.reduce((s, x) => s + x.qty, 0)} items)</h3>
            <div className="checkout-aside-items">
              {availableItems.slice(0, 4).map((it) => (
                <div className="checkout-aside-item" key={`${it.id}-${it.unit || ''}`}>
                  <span>
                    {it.name} × {it.qty}
                  </span>
                  <b className="num-tabular">
                    {Number(it.price) > 0 ? money(Number(it.price) * it.qty) : 'Pending'}
                  </b>
                </div>
              ))}
              {availableItems.length > 4 && (
                <div className="tiny muted">+{availableItems.length - 4} more item(s) in bag</div>
              )}
            </div>
            <div className="summary-line num-tabular">
              <span>Subtotal</span>
              <b>{pricedItems.length > 0 ? money(pricedSubtotal) : 'Pending'}</b>
            </div>
            {discount > 0 && (
              <div className="summary-line num-tabular">
                <span>Discount</span>
                <b>−{money(discount)}</b>
              </div>
            )}
            <div className="summary-line num-tabular">
              <span>GST (5%)</span>
              <b>{money(gstTax)}</b>
            </div>
            <div className="summary-line num-tabular">
              <span>Delivery</span>
              <b>{deliveryFee === 0 ? 'Free' : money(deliveryFee)}</b>
            </div>
            <div className="summary-total num-tabular">
              <span>Total Payable</span>
              <b>{money(finalPayable)}</b>
            </div>
          </aside>
        )}
      </div>

      {/* ==================== STEP 3 – ORDER CONFIRMATION ==================== */}
      {step === 3 && (
        <div className="success-state" data-testid="checkout-step-confirmation">
          {['initiated', 'processing', 'verification'].includes(payOutcome) && (
            <>
              <div className="success-icon">
                <ShieldCheck size={32} />
              </div>
              <span className="eyebrow">
                {payOutcome === 'initiated'
                  ? 'PAYMENT INITIATED'
                  : payOutcome === 'processing'
                  ? 'PROCESSING PAYMENT'
                  : 'VERIFYING PAYMENT'}
              </span>
              <h2>Confirming your order...</h2>
            </>
          )}

          {(payOutcome === 'failed' || payOutcome === 'cancelled') && (
            <>
              <div className="success-icon failed-icon">
                <XCircle size={32} />
              </div>
              <span className="eyebrow">
                {payOutcome === 'cancelled' ? 'PAYMENT CANCELLED' : 'PAYMENT FAILED'}
              </span>
              <h1>
                {payOutcome === 'cancelled'
                  ? 'Payment was cancelled.'
                  : 'Payment was not completed.'}
              </h1>
              <p>
                Your cart and delivery address are preserved. No unpaid order was confirmed.
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setPayOutcome('idle');
                    setStep(2);
                  }}
                >
                  <RefreshCw size={15} /> Retry payment
                </button>
                <button type="button" className="btn light" onClick={() => go('Cart')}>
                  Return to cart
                </button>
              </div>
            </>
          )}

          {payOutcome === 'pending' && (
            <>
              <div className="success-icon pending-icon">
                <AlertTriangle size={32} />
              </div>
              <span className="eyebrow">PAYMENT PENDING</span>
              <h1>Awaiting payment confirmation.</h1>
              <p className="num-tabular">
                Order <b>{lastOrder?.id}</b> is saved under <b>To Pay</b> in My Orders.
              </p>
              <button
                type="button"
                className="btn primary"
                onClick={() => go(mode === 'B2B' ? 'Orders & invoices' : 'My Orders')}
              >
                View Order Details
              </button>
            </>
          )}

          {payOutcome === 'success' && (
            <>
              <div className="success-icon check-pop">
                <AnimatedIcon src="/animated icon/check.mp4" fallback={Check} size={56} active />
              </div>
              <span className="eyebrow">ORDER CONFIRMED</span>
              <h1>Thank you! Your order is confirmed.</h1>
              <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--cocoa-brown)' }}>
                Order ID: <span className="num-tabular" data-testid="confirmed-order-id">{lastOrder?.id}</span>
              </p>

              <div className="payment-receipt num-tabular">
                <div>
                  <span>Order ID</span>
                  <b>{lastOrder?.id}</b>
                </div>
                <div>
                  <span>Payment method</span>
                  <b>{lastOrder?.paymentMethod}</b>
                </div>
                <div>
                  <span>Order date</span>
                  <b>{lastOrder?.date}</b>
                </div>
                <div>
                  <span>Est. delivery</span>
                  <b>{lastOrder?.expectedDelivery}</b>
                </div>
                {(lastOrderSnapshot?.delivery?.address || lastOrderSnapshot?.delivery?.formatted_address) && (
                  <div>
                    <span>Delivering to</span>
                    <b>
                      {formatCleanAddress(lastOrderSnapshot.delivery)}
                      {lastOrderSnapshot.delivery.phone ? ` · ${lastOrderSnapshot.delivery.phone}` : ''}
                    </b>
                  </div>
                )}
              </div>

              {confirmationItems.length > 0 && (
                <div
                  className="form-card"
                  style={{ width: '100%', maxWidth: 560, textAlign: 'left', margin: '14px auto' }}
                  data-testid="confirmed-order-summary"
                >
                  <h4 style={{ margin: '0 0 10px' }}>Itemized Order Summary Bill</h4>
                  <div className="order-items-table" style={{ marginBottom: 12 }}>
                    {confirmationItems.map((it, idx) => (
                      <div className="order-item-row" key={`${it.id}-${idx}`}>
                        <ProductArt product={it} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <b>{it.name}</b>
                          <span className="muted tiny num-tabular" style={{ display: 'block' }}>
                            {it.packageName ? `${it.packageName} (${it.packageSize})` : it.unit || '100 g'} ·{' '}
                            {it.qty} × {Number(it.price) > 0 ? money(it.price) : 'Quote'}
                          </span>
                        </div>
                        <b className="num-tabular" style={{ marginLeft: 'auto', flexShrink: 0 }}>
                          {Number(it.price) > 0 ? money(Number(it.price) * it.qty) : 'Pending quote'}
                        </b>
                      </div>
                    ))}
                  </div>
                  {lastOrderSnapshot && (
                    <>
                      <div className="summary-line num-tabular">
                        <span>Subtotal</span>
                        <b>{money(lastOrderSnapshot.subtotal)}</b>
                      </div>
                      {lastOrderSnapshot.discount > 0 && (
                        <div className="summary-line num-tabular">
                          <span>Discount {lastOrderSnapshot.appliedCoupon ? `(${lastOrderSnapshot.appliedCoupon})` : ''}</span>
                          <b>−{money(lastOrderSnapshot.discount)}</b>
                        </div>
                      )}
                      <div className="summary-line num-tabular">
                        <span>GST (5%)</span>
                        <b>{money(lastOrderSnapshot.gstTax)}</b>
                      </div>
                      <div className="summary-line num-tabular">
                        <span>Shipping Fee</span>
                        <b>{lastOrderSnapshot.deliveryFee === 0 ? 'Free' : money(lastOrderSnapshot.deliveryFee)}</b>
                      </div>
                      <div className="summary-line num-tabular">
                        <span>Payment Method</span>
                        <b>{lastOrder?.paymentMethod || lastOrderSnapshot.paymentMethod}</b>
                      </div>
                    </>
                  )}
                  <div className="summary-total num-tabular">
                    <span>Grand Total</span>
                    <b>
                      {lastOrder?.unpricedCount > 0
                        ? 'Pending quote'
                        : money(lastOrder?.total || 0)}
                    </b>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
                <button
                  type="button"
                  className="btn primary"
                  data-testid="confirmation-view-orders"
                  onClick={() => go(mode === 'B2B' ? 'Orders & invoices' : 'My Orders')}
                >
                  View Order Details
                </button>
                <button
                  type="button"
                  className="btn light"
                  data-testid="confirmation-continue-shopping"
                  onClick={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
                >
                  Continue Shopping
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {demoGatewaySession && (
        <RazorpayShowcaseModal
          session={demoGatewaySession}
          onSuccess={(verifyRes) => {
            const activeSession = demoGatewaySession;
            setDemoGatewaySession(null);
            submittedOrderRef.current = true;
            setLastOrder({
              ...activeSession.order,
              paymentStatus: 'Paid',
              paymentState: 'Confirmed',
              trackingStep: 1,
              paymentMethod: verifyRes?.paymentMethodLabel || activeSession.order.paymentMethod,
            });
            setLastOrderSnapshot({
              ...activeSession.snapshot,
              paymentMethod: verifyRes?.paymentMethodLabel || activeSession.snapshot.paymentMethod,
            });
            if (onPaymentVerified) {
              onPaymentVerified(activeSession.orderId, verifyRes);
            } else {
              setStep(3);
              setPayOutcome('success');
            }
          }}
          onFailure={(msg) => {
            const orderId = demoGatewaySession.orderId;
            setDemoGatewaySession(null);
            submittedOrderRef.current = false;
            setToast?.(msg || 'Payment failed. Please try again.');
            onPaymentCancelled?.(orderId, true);
          }}
          onCancel={(msg) => {
            const orderId = demoGatewaySession.orderId;
            setDemoGatewaySession(null);
            submittedOrderRef.current = false;
            setToast?.(msg || 'Payment cancelled.');
            onPaymentCancelled?.(orderId, false);
          }}
        />
      )}
    </>
  );
}

export function OrdersPage({
  orders,
  setOrders,
  mode,
  go,
  onReorder,
  pushNotification,
  setToast,
}) {
  const [tab, setTab] = useState('All Orders');
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [cancelNote, setCancelNote] = useState('');
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState(RETURN_REASONS[0]);
  const [returnEvidence, setReturnEvidence] = useState('');

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;

  const updateOrder = (id, patch) => {
    setOrders((prev) => {
      const next = (prev || []).map((o) => (o.id === id ? { ...o, ...patch } : o));
      localStorage.setItem('blendsy-orders', JSON.stringify(next));
      return next;
    });
  };

  const getCategoryTab = (o) => {
    const statusText = String(o.deliveryStatus || o.status || '');
    const payText = String(o.paymentStatus || '');
    if (o.cancelled || /cancel/i.test(statusText) || /cancel/i.test(payText)) return 'Cancelled';
    if (o.returnStatus || /return|refund/i.test(statusText) || /refund/i.test(payText)) return 'Returned / Refunded';
    if (o.paymentState === 'To Pay' || /pending|to pay|unpaid|cod_pending/i.test(payText)) return 'To Pay';
    const st = o.trackingStep ?? 1;
    if (st >= 6 || /deliver/i.test(statusText)) return 'Delivered';
    if (st >= 4 || /ship|out for/i.test(statusText)) return 'Shipped';
    return 'Processing';
  };

  const filteredOrders = orders.filter((o) =>
    tab === 'All Orders' ? true : getCategoryTab(o) === tab
  );

  const advanceTracking = (order) => {
    const cur = typeof order.trackingStep === 'number' ? order.trackingStep : 1;
    if (cur >= TRACKING_STAGES.length - 1) return;
    const nextStep = cur + 1;
    const stageName = TRACKING_STAGES[nextStep];
    const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    updateOrder(order.id, {
      trackingStep: nextStep,
      deliveryStatus: stageName,
      timestamps: { ...(order.timestamps || {}), [nextStep]: `${order.date} ${now}` },
    });
    pushNotification?.(`Order ${order.id}: ${stageName}`);
    setToast(`Simulated tracking updated: ${stageName}`);
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    if ((cancelTarget.trackingStep || 0) >= 4) {
      setToast('Shipped or delivered orders cannot be cancelled here. Contact support.');
      setCancelTarget(null);
      return;
    }
    const targetId = cancelTarget.id;
    const reasonText = cancelNote ? `${cancelReason} — ${cancelNote}` : cancelReason;
    const refundStatus =
      cancelTarget.paymentMethod === 'Cash on Delivery'
        ? 'No refund needed (COD)'
        : 'Refund Initiated';

    if (isSupabaseConfigured()) {
      try {
        await invokeEdgeFunction(`checkout-order/orders/${encodeURIComponent(targetId)}/cancel`, {
          method: 'POST',
          body: { reason: reasonText },
        });
        triggerSheetsSync('order_cancelled');
      } catch (err) {
        setToast(err.message || 'Could not cancel order.');
        setCancelTarget(null);
        return;
      }
    }

    updateOrder(targetId, {
      cancelled: true,
      cancelReason,
      cancelNote,
      refundStatus,
      deliveryStatus: 'Cancelled',
      status: 'Cancelled',
    });
    pushNotification?.(`Order ${targetId} cancelled (${refundStatus}).`);
    setToast(`Order ${targetId} cancelled.`);
    setCancelTarget(null);
    setCancelNote('');
  };

  const confirmReturn = async () => {
    if (!returnTarget) return;
    const targetId = returnTarget.id;
    const reasonText = returnEvidence ? `${returnReason} (${returnEvidence})` : returnReason;
    if (isSupabaseConfigured()) {
      try {
        await invokeEdgeFunction(`checkout-order/orders/${encodeURIComponent(targetId)}/return`, {
          method: 'POST',
          body: { reason: reasonText },
        });
        triggerSheetsSync('order_return_requested');
      } catch (err) {
        setToast(err?.message || 'Could not submit return request.');
        setReturnTarget(null);
        return;
      }
    }
    updateOrder(targetId, {
      returnStatus: 'Return Requested',
      returnReason,
      returnEvidence,
      refundStatus: 'Pending Quality Check',
      deliveryStatus: 'Return Requested',
      status: 'Return Requested',
    });
    pushNotification?.(`Return requested for order ${targetId}.`);
    setToast(`Return request submitted for ${targetId}.`);
    setReturnTarget(null);
    setReturnEvidence('');
  };

  const isOrderPaid = (order) =>
    !order?.cancelled &&
    ['paid', 'successful', 'captured'].includes(String(order?.paymentStatus || '').toLowerCase());

  const downloadInvoice = async (order) => {
    if (!isOrderPaid(order)) {
      setToast?.('Invoice is available only after payment is confirmed.');
      return;
    }
    const invoicePath = order.invoice_storage_path || order.invoiceStoragePath || '';

    if (invoicePath) {
      try {
        const signedUrl = await getInvoiceSignedUrl(invoicePath, 3600);
        if (signedUrl) {
          window.open(signedUrl, '_blank', 'noopener,noreferrer');
          setToast('GST invoice PDF opened.');
          return;
        }
      } catch {
        // Fall back to local invoice summary if no PDF is uploaded yet
      }
    }

    const lines = [
      `BLENDSY — ORDER INVOICE (DEMO)`,
      `Order ID: ${order.id}`,
      `Date: ${order.date}`,
      `Payment Method: ${order.paymentMethod || 'Demo'}`,
      `Status: ${order.status}`,
      `----------------------------------------`,
      ...(order.items || []).map(
        (it) =>
          `${it.name} x ${it.qty} (${it.unit || '100 g'}) - ${
            Number(it.price) > 0 ? money(it.price * it.qty) : 'Pending quote'
          }`
      ),
      `----------------------------------------`,
      `Total: ${order.unpricedCount > 0 ? 'Pending confirmation' : money(order.total)}`,
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blendsy-invoice-${order.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setToast('Invoice downloaded.');
  };

  const copyOrderId = (id) => {
    navigator.clipboard?.writeText(id).catch(() => {});
    setToast(`Copied Order ID ${id}`);
  };

  if (selectedOrder) {
    const stepIdx =
      typeof selectedOrder.trackingStep === 'number' ? selectedOrder.trackingStep : 1;
    return (
      <>
        <button
          type="button"
          className="back-link"
          onClick={() => setSelectedOrderId(null)}
        >
          ← Back to My Orders
        </button>
        <PageIntro
          eyebrow={`ORDER ${selectedOrder.id}`}
          title={
            selectedOrder.cancelled
              ? 'Order Cancelled'
              : selectedOrder.returnStatus || selectedOrder.deliveryStatus || 'Order Placed'
          }
          desc={`Placed on ${selectedOrder.date} · Expected delivery: ${
            selectedOrder.expectedDelivery || '3–5 business days'
          }`}
          action={
            <button
              type="button"
              className="btn light sm"
              onClick={() => copyOrderId(selectedOrder.id)}
            >
              <Copy size={14} /> Copy Order ID
            </button>
          }
        />

        <div className="security-banner" style={{ marginBottom: 20 }}>
          <AnimatedIcon
            src={
              stepIdx === TRACKING_STAGES.length - 1
                ? '/animated icon/delivered.mp4'
                : '/animated icon/trackorder.mp4'
            }
            fallback={Truck}
            size={28}
            active
          />
          <span>
            <b>Live Order Tracking:</b>{' '}
            {selectedOrder.courier || selectedOrder.awbNumber ? (
              <>
                {selectedOrder.courier ? `Courier: ${selectedOrder.courier}` : ''}
                {selectedOrder.courier && selectedOrder.awbNumber ? ' · ' : ''}
                {selectedOrder.awbNumber ? `Tracking ID: ${selectedOrder.awbNumber}` : ''}
                {selectedOrder.expectedDelivery ? ` · Est. delivery: ${selectedOrder.expectedDelivery}` : ''}
              </>
            ) : (
              <>
                Estimated delivery: {selectedOrder.expectedDelivery || '3–5 business days'} · Updates automatically as Blendsy Operations processes and ships your order.
              </>
            )}
          </span>
          {ENABLE_DEV_SIMULATION && !selectedOrder.cancelled && stepIdx < TRACKING_STAGES.length - 1 && (
            <button
              type="button"
              className="btn light sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => advanceTracking(selectedOrder)}
            >
              Simulate next stage
            </button>
          )}
        </div>

        {/* 7-Stage Visual Tracking Timeline */}
        <div className="form-card" style={{ maxWidth: '100%', marginBottom: 24 }}>
          <h3>Shipment Tracking Timeline</h3>
          <div className="tracking-timeline">
            {TRACKING_STAGES.map((stage, i) => {
              const reached = !selectedOrder.cancelled && i <= stepIdx;
              const isActive = !selectedOrder.cancelled && i === stepIdx;
              const ts = selectedOrder.timestamps?.[i] || (i === 0 ? selectedOrder.date : '');
              return (
                <div
                  key={stage}
                  className={`timeline-step ${reached ? 'reached' : ''} ${
                    isActive ? 'current' : ''
                  }`}
                >
                  <div className="timeline-dot">{reached ? <Check size={12} /> : i + 1}</div>
                  <span>{stage}</span>
                  {ts && <small className="muted tiny num-tabular">{ts}</small>}
                </div>
              );
            })}
          </div>
          {selectedOrder.refundStatus && (
            <div className="security-banner" style={{ marginTop: 16, marginBottom: 0 }}>
              <span>
                Refund status: <b>{selectedOrder.refundStatus}</b>
              </span>
            </div>
          )}
        </div>

        <div className="form-card" style={{ maxWidth: '100%' }}>
          <h3>Order Summary Bill &amp; Actions</h3>
          <div className="order-items-table">
            {(selectedOrder.items || []).map((it, idx) => (
              <div className="order-item-row" key={idx}>
                <ProductArt product={it} />
                <div>
                  <b>{it.name}</b>
                  <span className="muted tiny num-tabular" style={{ display: 'block' }}>
                    {it.unit || '100 g'} · {it.qty} × {Number(it.price) > 0 ? money(it.price) : 'Quote'}
                    {it.creatorName ? ` · Seller: ${it.creatorName}` : ' · Seller: Blendsy'}
                  </span>
                </div>
                <b className="num-tabular" style={{ marginLeft: 'auto' }}>
                  {Number(it.price) > 0 ? money(Number(it.price) * Number(it.qty || 1)) : 'Pending quote'}
                </b>
              </div>
            ))}
          </div>

          {(() => {
            const calcSubtotal =
              Number(selectedOrder.subtotal || 0) > 0
                ? Number(selectedOrder.subtotal)
                : (selectedOrder.items || []).reduce(
                    (s, it) => s + Number(it.price || 0) * Number(it.qty || 1),
                    0
                  );
            const calcDiscount = Number(selectedOrder.discount || 0);
            const calcShipping = Number(selectedOrder.deliveryFee || 0);
            const calcGst =
              selectedOrder.gstTax !== undefined && selectedOrder.gstTax !== null
                ? Number(selectedOrder.gstTax)
                : Math.max(0, Math.round((calcSubtotal - calcDiscount) * 0.05));
            const calcTotal = Number(selectedOrder.total || 0);
            return (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border, #e7ded0)' }} data-testid="order-details-summary-bill">
                <div className="summary-line num-tabular">
                  <span>Subtotal</span>
                  <b>{money(calcSubtotal)}</b>
                </div>
                {calcDiscount > 0 && (
                  <div className="summary-line num-tabular">
                    <span>Discount {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}</span>
                    <b>−{money(calcDiscount)}</b>
                  </div>
                )}
                <div className="summary-line num-tabular">
                  <span>GST (5%)</span>
                  <b>{money(calcGst)}</b>
                </div>
                <div className="summary-line num-tabular">
                  <span>Shipping Fee</span>
                  <b>{calcShipping === 0 ? 'Free' : money(calcShipping)}</b>
                </div>
                <div className="summary-line num-tabular">
                  <span>Payment Method</span>
                  <b>{selectedOrder.paymentMethod || 'Razorpay'} ({selectedOrder.paymentStatus || 'Pending'})</b>
                </div>
                <div className="summary-total num-tabular">
                  <span>Grand Total</span>
                  <b>{selectedOrder.unpricedCount > 0 ? 'Pending confirmation' : money(calcTotal)}</b>
                </div>
              </div>
            );
          })()}

          {selectedOrder.delivery && (
            <p className="muted tiny" style={{ marginTop: 14 }}>
              Delivery address: {formatCleanAddress(selectedOrder.delivery)}
              {selectedOrder.delivery.phone ? ` · Phone: ${selectedOrder.delivery.phone}` : ''}
            </p>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn primary" onClick={() => onReorder(selectedOrder)}>
              <RotateCcw size={15} /> Buy Again
            </button>
            {isOrderPaid(selectedOrder) && (
              <button
                type="button"
                className="btn light"
                onClick={() => downloadInvoice(selectedOrder)}
              >
                <Download size={15} /> Download Invoice
              </button>
            )}
            {!selectedOrder.cancelled && stepIdx < 4 && (
              <button
                type="button"
                className="btn light"
                onClick={() => setCancelTarget(selectedOrder)}
              >
                <XCircle size={15} /> Cancel Order
              </button>
            )}
            {!selectedOrder.cancelled &&
              stepIdx === TRACKING_STAGES.length - 1 &&
              !selectedOrder.returnStatus && (
                <button
                  type="button"
                  className="btn light"
                  onClick={() => setReturnTarget(selectedOrder)}
                >
                  Request Return / Refund
                </button>
              )}
            <button
              type="button"
              className="btn light"
              onClick={() => go('Help & support')}
            >
              <MessageCircle size={15} /> Contact Support
            </button>
          </div>
        </div>

        {/* Cancel Modal */}
        {cancelTarget && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cancel Order">
            <div className="modal-card">
              <h3>Cancel Order {cancelTarget.id}</h3>
              <p className="muted tiny">Select a reason for cancellation:</p>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Reason</label>
                <select
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                >
                  {CANCEL_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Additional notes (optional)</label>
                <textarea
                  rows="2"
                  value={cancelNote}
                  onChange={(e) => setCancelNote(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn light"
                  onClick={() => setCancelTarget(null)}
                >
                  Keep order
                </button>
                <button type="button" className="btn primary" onClick={confirmCancel}>
                  Confirm cancellation
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Return Modal */}
        {returnTarget && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Return Request">
            <div className="modal-card">
              <h3>Return / Refund Request · {returnTarget.id}</h3>
              <div className="field" style={{ margin: '12px 0' }}>
                <label>Return reason</label>
                <select
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                >
                  {RETURN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Photo evidence (optional)</label>
                <label className="upload-btn">
                  <ImagePlus size={15} /> {returnEvidence ? 'Photo attached' : 'Upload photo'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => setReturnEvidence(e.target.files?.[0]?.name || '')}
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn light"
                  onClick={() => setReturnTarget(null)}
                >
                  Cancel
                </button>
                <button type="button" className="btn primary" onClick={confirmReturn}>
                  Submit return request
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <PageIntro
        eyebrow="ORDER MANAGEMENT"
        title="My Orders"
        desc="Clear status tracking, instant invoice downloads, cancellations, returns and Buy Again."
      />

      <div className="chips" style={{ marginBottom: 20 }}>
        {[
          'All Orders',
          'To Pay',
          'Processing',
          'Shipped',
          'Delivered',
          'Cancelled',
          'Returned / Refunded',
        ].map((t) => (
          <button
            type="button"
            key={t}
            className={tab === t ? 'chip active' : 'chip'}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {filteredOrders.length ? (
        <div className="orders-list">
          {filteredOrders.map((o) => {
            const safeItems = Array.isArray(o.items) ? o.items : [];
            const firstItem = safeItems[0] || { name: 'Blendsy Order', unit: '100 g', qty: 1 };
            return (
              <article className="order-card" key={o.id}>
                <div className="order-card-main">
                  <div className="order-thumb">
                    <ProductArt product={firstItem} />
                  </div>
                  <div>
                    <span className="eyebrow num-tabular">{o.id}</span>
                    <h3>
                      {firstItem?.name}
                      {safeItems.length > 1 ? ` + ${safeItems.length - 1} more` : ''}
                    </h3>
                    <span className="muted tiny num-tabular">
                      {firstItem?.unit || '100 g'} · Qty: {safeItems.reduce((s, x) => s + Number(x.qty || 1), 0)}{' '}
                      · Placed {o.date} · {o.unpricedCount > 0 ? 'Pending price' : money(o.total)}
                    </span>
                    <div className="order-badges">
                      <span className="pill-badge">{o.paymentStatus || 'Sandbox'}</span>
                      <span className="status">
                        {o.deliveryStatus || TRACKING_STAGES[o.trackingStep || 1]}
                      </span>
                      {o.expectedDelivery && !o.cancelled && (
                        <span className="muted tiny num-tabular">
                          Est: {o.expectedDelivery}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="order-actions">
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={() => setSelectedOrderId(o.id)}
                  >
                    <PackageCheck size={14} /> Track &amp; details
                  </button>
                  <button type="button" className="btn light sm" onClick={() => onReorder(o)}>
                    <RotateCcw size={13} /> Buy Again
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title="No orders in this category"
          desc="Your next favourite blend is waiting to be discovered."
          action="Explore blends"
          onAction={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
        />
      )}
    </>
  );
}
