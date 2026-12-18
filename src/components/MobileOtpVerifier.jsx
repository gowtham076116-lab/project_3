import React, { useEffect, useRef, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import {
  DEMO_OTP_CODE,
  formatIndianMobile,
  isValidIndianMobile,
  normalizeIndianMobile,
  persistVerifiedMobile,
  sendMobileOtp,
  verifyMobileOtp,
} from '../services/otpService';

/**
 * Reusable Mobile OTP Verification component (Twilio-Verify drop-in ready).
 * Uses self-contained inline styles aligned with Blendsy's warm parchment/terracotta palette
 * so global CSS files remain untouched.
 */
export function MobileOtpVerifier({
  phone = '',
  verifiedPhone = '',
  isVerified = false,
  persistToProfile = true,
  onVerified,
  setToast,
  compact = false,
}) {
  const cleanPhone = normalizeIndianMobile(phone);
  const cleanVerified = normalizeIndianMobile(verifiedPhone);
  const validPhone = isValidIndianMobile(cleanPhone);
  const alreadyVerified = Boolean(isVerified && validPhone && (!cleanVerified || cleanPhone === cleanVerified));

  const [otpSent, setOtpSent] = useState(false);
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState(0);
  const [demoNotice, setDemoNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRefs = useRef([]);

  // Reset OTP entry if the user edits the phone number
  useEffect(() => {
    setOtpSent(false);
    setDigits(['', '', '', '', '', '']);
    setError('');
    setDemoNotice('');
    setCountdown(0);
  }, [cleanPhone]);

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const t = window.setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const handleSendOtp = async () => {
    setError('');
    if (!validPhone) {
      setError('Enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }
    setBusy(true);
    try {
      const res = await sendMobileOtp(cleanPhone);
      setOtpSent(true);
      setDigits(['', '', '', '', '', '']);
      setCountdown(30);
      setDemoNotice(res.notice);
      setToast?.(res.notice);
      window.setTimeout(() => inputRefs.current[0]?.focus?.(), 60);
    } catch (err) {
      setError(err?.message || 'Could not send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleDigitChange = (idx, rawVal) => {
    const onlyDigits = String(rawVal || '').replace(/\D/g, '');
    setError('');
    if (onlyDigits.length > 1) {
      // Handle paste or autofill
      const next = [...digits];
      for (let i = 0; i < 6; i += 1) {
        next[i] = onlyDigits[i] || '';
      }
      setDigits(next);
      const focusIdx = Math.min(5, onlyDigits.length);
      inputRefs.current[focusIdx]?.focus?.();
      return;
    }
    const next = [...digits];
    next[idx] = onlyDigits.slice(-1);
    setDigits(next);
    if (onlyDigits && idx < 5) {
      inputRefs.current[idx + 1]?.focus?.();
    }
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus?.();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputRefs.current[idx - 1]?.focus?.();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      inputRefs.current[idx + 1]?.focus?.();
    }
  };

  const handleVerify = async () => {
    setError('');
    const code = digits.join('');
    setBusy(true);
    try {
      const res = await verifyMobileOtp(cleanPhone, code, DEMO_OTP_CODE);
      if (persistToProfile) {
        await persistVerifiedMobile(cleanPhone);
      }
      setOtpSent(false);
      setDemoNotice('');
      setToast?.(`Mobile ${res.formatted} verified successfully!`);
      onVerified?.(cleanPhone, res);
    } catch (err) {
      setError(err?.message || 'Invalid OTP. Please enter 123456 for demo verification.');
    } finally {
      setBusy(false);
    }
  };

  if (alreadyVerified) {
    return (
      <div
        data-testid="mobile-verified-badge"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '5px 10px',
          borderRadius: 999,
          background: '#E8F6EE',
          color: '#1E6B43',
          border: '1px solid #BCE3CC',
          fontSize: 12,
          fontWeight: 700,
          marginTop: 6,
        }}
      >
        <ShieldCheck size={14} /> Mobile Verified ({formatIndianMobile(cleanPhone)}) ✓
      </div>
    );
  }

  return (
    <div
      data-testid="mobile-otp-verifier"
      style={{
        marginTop: 8,
        padding: compact ? '10px 12px' : '12px 14px',
        borderRadius: 10,
        background: '#FAF6F0',
        border: '1px solid #E6DDD1',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#4A3A31' }}>
          {validPhone
            ? `Verify ${formatIndianMobile(cleanPhone)} via OTP`
            : 'Enter a valid 10-digit Indian mobile number (+91) to verify'}
        </span>
        <button
          type="button"
          data-testid="send-otp-btn"
          disabled={!validPhone || busy || countdown > 0}
          onClick={handleSendOtp}
          style={{
            padding: '6px 12px',
            borderRadius: 8,
            border: '1px solid #9E2B25',
            background: !validPhone || countdown > 0 ? '#F2ECE4' : '#9E2B25',
            color: !validPhone || countdown > 0 ? '#8A7B70' : '#FFFFFF',
            borderColor: !validPhone || countdown > 0 ? '#DDD2C4' : '#9E2B25',
            fontSize: 12,
            fontWeight: 700,
            cursor: !validPhone || busy || countdown > 0 ? 'not-allowed' : 'pointer',
          }}
        >
          {otpSent
            ? countdown > 0
              ? `Resend OTP in ${countdown}s`
              : 'Resend OTP'
            : 'Send OTP'}
        </button>
      </div>

      {demoNotice && (
        <div
          data-testid="otp-demo-banner"
          style={{
            marginTop: 9,
            padding: '8px 10px',
            borderRadius: 8,
            background: '#FFF7E6',
            border: '1px solid #F0D59B',
            color: '#6E4B0A',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {demoNotice}
        </div>
      )}

      {otpSent && (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {digits.map((d, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={d}
                  aria-label={`OTP digit ${idx + 1}`}
                  data-testid={`otp-digit-${idx}`}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  style={{
                    width: 36,
                    height: 38,
                    textAlign: 'center',
                    fontSize: 16,
                    fontWeight: 700,
                    borderRadius: 8,
                    border: '1.5px solid #D5C8B8',
                    background: '#FFFFFF',
                    color: '#241B16',
                  }}
                />
              ))}
            </div>
            <button
              type="button"
              data-testid="verify-otp-btn"
              disabled={busy || digits.join('').length !== 6}
              onClick={handleVerify}
              style={{
                padding: '9px 14px',
                borderRadius: 8,
                border: 'none',
                background: digits.join('').length === 6 ? '#2B1B17' : '#D5C8B8',
                color: '#FFFFFF',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: busy || digits.join('').length !== 6 ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Check size={14} /> {busy ? 'Verifying...' : 'Verify Mobile Number'}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          data-testid="otp-error"
          style={{
            marginTop: 8,
            padding: '7px 10px',
            borderRadius: 8,
            background: '#FDF2F2',
            border: '1px solid #F5C2C0',
            color: '#9E2B25',
            fontSize: 12,
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
}
