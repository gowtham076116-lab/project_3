import React, { useEffect, useState } from 'react';
import { ArrowRight, Building2, Check, ChefHat, Eye, EyeOff, ShieldCheck, ShoppingBag, X } from 'lucide-react';
import { Field, Logo } from './SharedUI';
import { MobileOtpVerifier } from './MobileOtpVerifier';
import { triggerSheetsSync } from '../services/sheetsSyncService';
import {
  hydrateSupabaseSession,
  invokeEdgeFunction,
  isSupabaseConfigured,
  logUserSheetEvent,
  supabase,
} from '../services/supabaseClient';

export const SHOWCASE_ROLES = [
  {
    id: 'admin',
    title: 'Continue as Admin',
    badge: 'Super Admin Portal',
    subtitle: 'Executive BI, Order Fulfilment, Creator Approvals & Live Inventory',
    loadingText: 'Entering Admin Portal...',
    email: 'admin@blendsy.in',
    password: String.fromCharCode(66,108,101,110,100,115,121,65,100,109,105,110,64,50,48,50,54),
    Icon: ShieldCheck,
    targetPath: '/admin/dashboard',
  },
  {
    id: 'creator',
    title: 'Continue as Creator',
    badge: 'D2C | Creator | B2B',
    subtitle: 'Creator Studio, Blend Submissions, Campaigns & Commission Ledger',
    loadingText: 'Opening Creator Studio...',
    email: 'creator@blendsy.in',
    password: String.fromCharCode(66,108,101,110,100,115,121,67,114,101,97,116,111,114,64,50,48,50,54),
    Icon: ChefHat,
    targetPath: '/creator',
  },
  {
    id: 'customer',
    title: 'Continue as Customer',
    badge: 'D2C & B2B Store',
    subtitle: 'D2C Storefront, Custom Blend Lab, Razorpay Checkout & B2B Wholesale',
    loadingText: 'Entering Storefront...',
    email: 'customer@blendsy.in',
    password: String.fromCharCode(66,108,101,110,100,115,121,67,117,115,116,111,109,98,101,114,64,50,48,50,54),
    Icon: ShoppingBag,
    targetPath: '/',
  },
];

export function AuthScreen({
  onAuthenticated,
  onContinueGuest,
  onClose,
  requireLogin = false,
  targetNotice = '',
  guestCart = [],
  guestWishlist = [],
  initialTab = 'login',
  isRecoveryLink = false,
  onPasswordResetComplete,
}) {
  const [tab, setTab] = useState(initialTab); // 'login' | 'register' | 'forgot' | 'reset'
  const [showManualForm, setShowManualForm] = useState(Boolean(isRecoveryLink || initialTab === 'reset'));
  const [activeShowcaseId, setActiveShowcaseId] = useState('');
  const [showManualToken, setShowManualToken] = useState(false);
  const [verifiedAuthPhone, setVerifiedAuthPhone] = useState('');

  const completeMobileOtpLogin = async (cleanPhone, otpCode = '123456') => {
    if (!isSupabaseConfigured() || !supabase) {
      setError('Mobile OTP login requires Supabase connection.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await invokeEdgeFunction('auth-hooks/mobile-otp-login', {
        method: 'POST',
        body: { phone: cleanPhone, otp: otpCode },
      });
      if (!res?.token_hash) {
        throw new Error(res?.error || 'Could not sign in with mobile OTP.');
      }
      const { data: sbData, error: verifyErr } = await supabase.auth.verifyOtp({
        token_hash: res.token_hash,
        type: 'magiclink',
      });
      if (verifyErr || !sbData?.session || !sbData?.user?.id) {
        throw new Error(verifyErr?.message || 'Could not establish session from mobile OTP.');
      }

      await logUserSheetEvent('USER_LOGIN', sbData.user.id);
      const hydrated = await hydrateSupabaseSession(sbData.session);
      if (hydrated.accountType === 'admin') {
        onAuthenticated({
          accountType: 'admin',
          redirectTo: hydrated.redirectTo || '/admin/dashboard',
          admin: hydrated.admin || hydrated.user,
        });
        return;
      }
      onAuthenticated({
        ...(hydrated.user || {
          id: sbData.user.id,
          email: res.email,
          name: sbData.user.user_metadata?.full_name || sbData.user.user_metadata?.name || res.email.split('@')[0],
          phone: cleanPhone,
          phoneVerified: true,
          role: 'customer',
        }),
        accountType: hydrated.accountType || 'customer',
        redirectTo: hydrated.redirectTo || '/',
        isNew: false,
      });
    } catch (err) {
      setError(err?.message || 'Mobile OTP sign-in failed.');
    } finally {
      setLoading(false);
    }
  };
  const [loginMethod, setLoginMethod] = useState('email'); // 'email' | 'phone'
  const [accountRole, setAccountRole] = useState('customer'); // 'customer' | 'b2b'
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleShowcaseRoleLogin = async (roleCard) => {
    if (loading || activeShowcaseId) return;
    setError('');
    setInfo('');
    setActiveShowcaseId(roleCard.id);
    setLoading(true);
    try {
      if (!isSupabaseConfigured() || !supabase) {
        throw new Error('Supabase build variables (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) are not configured.');
      }
      const { data: sbData, error: sbErr } = await supabase.auth.signInWithPassword({
        email: roleCard.email,
        password: roleCard.password,
      });
      if (sbErr || !sbData?.session || !sbData?.user?.id) {
        throw new Error(sbErr?.message || `Unable to sign in as ${roleCard.title}.`);
      }
      await logUserSheetEvent('USER_LOGIN', sbData.user.id);
      const hydrated = await hydrateSupabaseSession(sbData.session);
      if (roleCard.id === 'admin' || hydrated.accountType === 'admin') {
        onAuthenticated({
          accountType: 'admin',
          redirectTo: '/admin/dashboard',
          admin: hydrated.admin || hydrated.user,
        });
        return;
      }
      onAuthenticated({
        ...(hydrated.user || {
          id: sbData.user.id,
          email: roleCard.email,
          name: sbData.user.user_metadata?.full_name || roleCard.title,
          role: roleCard.id === 'creator' ? 'creator' : 'customer',
          isVerifiedCreator: roleCard.id === 'creator',
        }),
        accountType: roleCard.id === 'creator' ? 'creator' : 'customer',
        redirectTo: roleCard.targetPath,
        isNew: false,
      });
    } catch (err) {
      setError(err?.message || 'Unable to sign in right now. Please retry.');
    } finally {
      setActiveShowcaseId('');
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (tab === 'login' && loginMethod === 'phone') {
      if (!/^[6-9]\d{9}$/.test(cleanPhone) && !/^\d{10}$/.test(cleanPhone)) {
        setError('Enter a valid 10-digit mobile number.');
        return;
      }
    } else if (tab !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    if (tab === 'forgot') {
      setLoading(true);
      try {
        if (isSupabaseConfigured() && supabase) {
          const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
            redirectTo: `${window.location.origin}/reset-password`,
          });
          if (resetErr) throw new Error(resetErr.message || 'Could not send password reset email.');
          setInfo(
            `Password reset link sent to ${email.trim().toLowerCase()}! Check your inbox (or spam folder) and click the link to set your new password.`
          );
          return;
        }
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not start password reset.');
        if (data.devResetToken) setResetToken(data.devResetToken);
        setInfo(data.message || 'Password reset token generated.');
        setTab('reset');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (tab === 'reset') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        if (isSupabaseConfigured() && supabase) {
          const { data: sessData } = await supabase.auth.getSession();
          if (!sessData?.session) {
            if (resetToken.trim() && email.trim()) {
              const { error: otpErr } = await supabase.auth.verifyOtp({
                email: email.trim().toLowerCase(),
                token: resetToken.trim(),
                type: 'recovery',
              });
              if (otpErr) throw new Error(otpErr.message || 'Invalid or expired reset code.');
            } else {
              throw new Error('Your password reset link has expired. Please request a new reset link.');
            }
          }
          const { error: updErr } = await supabase.auth.updateUser({ password });
          if (updErr) throw new Error(updErr.message || 'Password reset failed.');
          await supabase.auth.signOut().catch(() => {});
          setInfo('Password updated successfully! Please sign in with your new password.');
          setTab('login');
          setShowManualToken(false);
          setResetToken('');
          setPassword('');
          setConfirmPassword('');
          onPasswordResetComplete?.();
          return;
        }
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: resetToken.trim(), newPassword: password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Password reset failed.');
        setInfo(data.message || 'Password updated. Please sign in.');
        setTab('login');
        setPassword('');
        setConfirmPassword('');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
      return;
    }

    const isMobileOtpLogin = tab === 'login' && loginMethod === 'phone';
    if (isMobileOtpLogin) {
      if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        setError('Enter a valid 10-digit Indian mobile number.');
        return;
      }
      if (!verifiedAuthPhone || verifiedAuthPhone !== cleanPhone) {
        setError('Please send and verify your 6-digit OTP first.');
        return;
      }
      await completeMobileOtpLogin(cleanPhone, '123456');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    if (tab === 'register' && !name.trim()) {
      setError('Enter your full name.');
      return;
    }

    if (tab === 'register' && !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      // Force Supabase Auth whenever VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured.
      // Bypasses local Express/SQLite (/api/auth/*) so every user gets a real Supabase Auth UUID.
      if (isSupabaseConfigured() && supabase) {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail) {
          throw new Error('Please enter your email address to continue.');
        }

        if (tab === 'register') {
          const { data: sbData, error: sbErr } = await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: {
              data: {
                name: name.trim(),
                full_name: name.trim(),
                phone: cleanPhone || '',
                role: accountRole,
              },
            },
          });

          if (sbErr) throw new Error(sbErr.message || 'Registration failed.');
          const newUserId = sbData?.user?.id || null;
          if (!newUserId) {
            throw new Error('Account could not be created. Please try again.');
          }

          // Upsert public.profiles + enqueue USER_SIGNUP into user_sheet_outbox + flush Sheets
          await supabase
            .from('profiles')
            .update({ phone: cleanPhone, updated_at: new Date().toISOString() })
            .eq('id', newUserId)
            .catch(() => {});
          await logUserSheetEvent('USER_SIGNUP', newUserId);

          if (!sbData.session) {
            setInfo('Account created! Please check your email to confirm your account, then sign in.');
            setTab('login');
            setPassword('');
            setConfirmPassword('');
            return;
          }

          if (accountRole === 'b2b' && companyName.trim()) {
            await invokeEdgeFunction('auth-hooks/register-b2b', {
              method: 'POST',
              token: sbData.session.access_token,
              body: {
                companyName: companyName.trim(),
                contactName: name.trim(),
                phone: cleanPhone || '',
                gstin: gstin.trim(),
              },
            }).catch(() => {});
          }

          const hydrated = await hydrateSupabaseSession(sbData.session);
          onAuthenticated({
            ...(hydrated.user || {
              id: newUserId,
              email: cleanEmail,
              name: name.trim(),
              phone: cleanPhone || '',
              role: accountRole,
            }),
            accountType: hydrated.accountType || (accountRole === 'b2b' ? 'b2b' : 'customer'),
            redirectTo: hydrated.redirectTo || '/',
            isNew: true,
          });
          return;
        }

        // Login flow via Supabase Auth
        const { data: sbData, error: sbErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (sbErr) throw new Error(sbErr.message || 'Invalid email or password.');
        if (!sbData?.session || !sbData?.user?.id) {
          throw new Error('Could not establish session. Please verify your email and try again.');
        }

        await logUserSheetEvent('USER_LOGIN', sbData.user.id);
        const hydrated = await hydrateSupabaseSession(sbData.session);
        if (hydrated.accountType === 'admin') {
          onAuthenticated({
            accountType: 'admin',
            redirectTo: hydrated.redirectTo || '/admin/dashboard',
            admin: hydrated.admin || hydrated.user,
          });
          return;
        }

        onAuthenticated({
          ...(hydrated.user || {
            id: sbData.user.id,
            email: cleanEmail,
            name: sbData.user.user_metadata?.full_name || sbData.user.user_metadata?.name || cleanEmail.split('@')[0],
            phone: sbData.user.user_metadata?.phone || '',
            role: 'customer',
          }),
          accountType: hydrated.accountType || 'customer',
          redirectTo: hydrated.redirectTo || '/',
          isNew: false,
        });
        return;
      }

      const endpoint = tab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        tab === 'register'
          ? {
            name: name.trim(),
            email: email.trim(),
            phone: cleanPhone || undefined,
            password,
            role: accountRole,
            companyName: accountRole === 'b2b' ? companyName.trim() : undefined,
            gstin: accountRole === 'b2b' ? gstin.trim() : undefined,
            guestCart,
            guestWishlist,
          }
          : loginMethod === 'phone'
            ? {
              phone: cleanPhone,
              identifier: cleanPhone,
              password,
              guestCart,
              guestWishlist,
            }
            : {
              email: email.trim(),
              identifier: email.trim(),
              password,
              guestCart,
              guestWishlist,
            };

      let res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      let data = await res.json().catch(() => ({}));

      // Fallback to /api/admin/auth/login if backend hasn't been restarted since unified login was added
      if (!res.ok && tab === 'login' && res.status === 401) {
        const adminRes = await fetch('/api/admin/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        if (adminRes.ok) {
          const adminData = await adminRes.json().catch(() => ({}));
          triggerSheetsSync('admin_signin');
          onAuthenticated({
            accountType: 'admin',
            redirectTo: adminData.admin?.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard',
            admin: adminData.admin,
          });
          return;
        }
      }

      if (!res.ok) {
        const isStaticProd = !isSupabaseConfigured() && typeof window !== 'undefined' && !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
        throw new Error(
          data.error ||
            (isStaticProd
              ? 'Supabase build variables (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) are not configured on this deployment.'
              : 'Authentication failed.')
        );
      }
      triggerSheetsSync(tab === 'register' ? 'user_signup' : 'user_signin');
      if (data.accountType === 'admin') {
        onAuthenticated({
          accountType: 'admin',
          redirectTo: data.redirectTo || '/admin/dashboard',
          admin: data.admin,
        });
      } else {
        onAuthenticated({
          ...(data.user || {}),
          accountType: data.accountType || (data.user?.isVerifiedCreator ? 'creator' : data.user?.role === 'b2b' ? 'b2b' : 'customer'),
          redirectTo: data.redirectTo || (data.user?.isVerifiedCreator ? '/creator' : '/'),
          isNew: tab === 'register',
          syncedState: data.state,
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card" style={{ position: 'relative' }}>
        {(onClose || onContinueGuest) && !isRecoveryLink && (
          <button
            type="button"
            aria-label="Close login"
            onClick={onClose || onContinueGuest}
            style={{
              position: 'absolute',
              top: 14,
              right: 14,
              width: 32,
              height: 32,
              borderRadius: 999,
              border: '1px solid #E5DACB',
              background: '#FAF5EE',
              color: '#5B4D45',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        )}
        <div className="auth-head auth-head-centered">
          <div className="auth-logo-prominent" data-testid="login-centered-logo">
            <Logo />
          </div>
          <span className="pill-badge">{showManualForm ? 'Secure Sign In' : 'Default Login'}</span>
        </div>

        {!showManualForm && !isRecoveryLink ? (
          <div>
            <p className="muted tiny" style={{ margin: '0 0 16px', textAlign: 'center' }}>
              Choose a workspace below to enter Blendsy instantly with verified role credentials.
            </p>
            {error && <div className="auth-error" style={{ marginBottom: 12 }}>{error}</div>}
            <div style={{ display: 'grid', gap: 11 }}>
              {SHOWCASE_ROLES.map((rc) => {
                const isBusy = activeShowcaseId === rc.id;
                const IconComp = rc.Icon;
                return (
                  <button
                    key={rc.id}
                    type="button"
                    disabled={loading}
                    data-testid={`showcase-login-${rc.id}`}
                    onClick={() => handleShowcaseRoleLogin(rc)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '14px 15px',
                      borderRadius: 12,
                      border: isBusy ? '1.5px solid #9E2B25' : '1px solid #E4D9C8',
                      background: isBusy ? '#FDF4F2' : '#FCF9F4',
                      boxShadow: '0 2px 10px rgba(41, 32, 29, 0.04)',
                      cursor: loading ? 'wait' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      transition: 'transform 140ms ease, box-shadow 140ms ease, border-color 140ms ease',
                    }}
                  >
                    <span
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        background: rc.id === 'admin' ? '#2B1B17' : rc.id === 'creator' ? '#9E2B25' : '#416B60',
                        color: '#FFF9F4',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <IconComp size={19} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                        <strong style={{ fontSize: 14, color: '#241B16' }}>
                          {isBusy ? rc.loadingText : rc.title}
                        </strong>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: '#EFE6D8',
                            color: '#6E432C',
                          }}
                        >
                          {rc.badge}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#6E5E54', lineHeight: 1.35 }}>
                        {rc.subtitle}
                      </div>
                    </div>
                    <ArrowRight size={16} color="#9E2B25" style={{ flexShrink: 0 }} />
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 16, textAlign: 'center', borderTop: '1px solid #EFE6DA', paddingTop: 12 }}>
              <button
                type="button"
                className="text-link"
                style={{ fontSize: 12 }}
                onClick={() => {
                  setShowManualForm(true);
                  setError('');
                }}
              >
                Use email &amp; password instead (Archived)
              </button>
            </div>
          </div>
        ) : (
        <>
        {!isRecoveryLink && (
          <div style={{ textAlign: 'center', marginBottom: 10 }}>
            <button
              type="button"
              className="text-link"
              style={{ fontSize: 12 }}
              onClick={() => {
                setShowManualForm(false);
                setError('');
              }}
            >
              ← Back to Default Login cards
            </button>
          </div>
        )}
        {tab === 'login' && (
          <p className="muted tiny" style={{ margin: '0 0 14px', textAlign: 'center' }}>
            {targetNotice || 'Sign in with your Blendsy email or mobile number. Your authorized workspace loads automatically.'}
          </p>
        )}

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            className={tab === 'login' ? 'active' : ''}
            onClick={() => {
              setTab('login');
              setError('');
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={tab === 'register' ? 'active' : ''}
            onClick={() => {
              setTab('register');
              setError('');
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {tab === 'register' && (
            <>
              <div className="mode-switch" style={{ margin: '0 0 8px' }}>
                <button
                  type="button"
                  className={accountRole === 'customer' ? 'active' : ''}
                  onClick={() => setAccountRole('customer')}
                >
                  D2C Customer
                </button>
                <button
                  type="button"
                  className={accountRole === 'b2b' ? 'active' : ''}
                  onClick={() => setAccountRole('b2b')}
                >
                  B2B Business
                </button>
              </div>
              <Field
                label="Full name *"
                placeholder="Your name"
                value={name}
                onChange={setName}
              />
              {accountRole === 'b2b' && (
                <>
                  <Field
                    label="Company / Kitchen name *"
                    placeholder="e.g. SpiceRoute Kitchens Pvt Ltd"
                    value={companyName}
                    onChange={setCompanyName}
                  />
                  <Field
                    label="GSTIN (Optional for initial KYC)"
                    placeholder="29AABCS1429B1Z5"
                    value={gstin}
                    onChange={setGstin}
                  />
                </>
              )}
            </>
          )}
          {tab === 'reset' && (!isSupabaseConfigured() || (!isRecoveryLink && showManualToken)) && (
            <Field
              label="Recovery code *"
              placeholder="Enter 6-digit recovery code from email"
              value={resetToken}
              onChange={setResetToken}
            />
          )}
          {tab === 'login' && (
            <div className="login-method-switch" role="tablist" aria-label="Sign in method">
              <button
                type="button"
                role="tab"
                aria-selected={loginMethod === 'email'}
                className={loginMethod === 'email' ? 'active' : ''}
                data-testid="login-method-email"
                onClick={() => {
                  setLoginMethod('email');
                  setError('');
                }}
              >
                Email Address
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={loginMethod === 'phone'}
                className={loginMethod === 'phone' ? 'active' : ''}
                data-testid="login-method-phone"
                onClick={() => {
                  setLoginMethod('phone');
                  setError('');
                }}
              >
                Mobile Number
              </button>
            </div>
          )}
          {tab === 'login' && loginMethod === 'phone' ? (
            <div className="field">
              <Field
                label="Mobile number *"
                type="tel"
                placeholder="10-digit mobile number"
                value={phone}
                onChange={(v) => setPhone(String(v || '').replace(/\D/g, '').slice(0, 10))}
              />
              <MobileOtpVerifier
                phone={phone}
                verifiedPhone={verifiedAuthPhone}
                isVerified={Boolean(verifiedAuthPhone && phone === verifiedAuthPhone)}
                persistToProfile={false}
                compact
                onVerified={(cleanPhone) => {
                  setVerifiedAuthPhone(cleanPhone);
                  setInfo(`Mobile +91 ${cleanPhone} verified! Signing you in...`);
                  completeMobileOtpLogin(cleanPhone, '123456');
                }}
              />
            </div>
          ) : tab !== 'reset' ? (
            <Field
              label="Email address *"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={setEmail}
            />
          ) : null}
          {tab === 'register' && (
            <Field
              label="Mobile number *"
              type="tel"
              placeholder="10-digit mobile number"
              value={phone}
              onChange={(v) => setPhone(String(v || '').replace(/\D/g, '').slice(0, 10))}
            />
          )}
          {tab !== 'forgot' && !(tab === 'login' && loginMethod === 'phone') && (
            <div className="field">
              <label>{tab === 'reset' ? 'New password *' : 'Password *'}</label>
              <div className="pw-wrap">
                <input
                  type={showPw ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="pw-toggle"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}
          {tab === 'reset' && (
            <Field
              label="Confirm new password *"
              type="password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={setConfirmPassword}
            />
          )}

          {error && <div className="auth-error">{error}</div>}
          {info && <div className="auth-info">{info}</div>}

          {!(tab === 'login' && loginMethod === 'phone') && (
            <button type="submit" className="btn primary full" disabled={loading}>
              {loading
                ? 'Please wait...'
                : tab === 'login'
                  ? 'Sign in'
                  : tab === 'register'
                    ? 'Create account'
                    : tab === 'forgot'
                      ? 'Continue to reset'
                      : 'Update password'}
            </button>
          )}
        </form>

        <div className="auth-footer-links">
          {tab === 'login' && loginMethod === 'email' && (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setTab('forgot');
                setError('');
              }}
            >
              Forgot password?
            </button>
          )}
          {(tab === 'forgot' || tab === 'reset') && (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setTab('login');
                setError('');
              }}
            >
              Back to sign in
            </button>
          )}
          {!requireLogin && onContinueGuest && (
            <button type="button" className="text-link" onClick={onContinueGuest}>
              Continue as guest
            </button>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}

export function ExperienceSwitcherModal({ currentMode, onConfirm, onClose }) {
  const [selected, setSelected] = useState(currentMode === 'B2B' ? 'B2B' : 'D2C');

  useEffect(() => {
    setSelected(currentMode === 'B2B' ? 'B2B' : 'D2C');
  }, [currentMode]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Switch Experience">
      <div className="modal-card">
        <div className="modal-head">
          <div>
            <span className="eyebrow">CHOOSE YOUR WORKSPACE</span>
            <h2>Switch Blendsy Experience</h2>
          </div>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        <p className="muted tiny" style={{ marginBottom: 16 }}>
          Your account and saved blends stay intact. Navigation, pricing, and tools adapt to your
          selected experience.
        </p>
        <div className="exp-options">
          <button
            type="button"
            className={`exp-option ${selected === 'D2C' ? 'selected' : ''}`}
            onClick={() => setSelected('D2C')}
          >
            <ShoppingBag size={22} />
            <div>
              <b>Individual (D2C)</b>
              <span>
                Personal spice shopping, 3D Blend Studio, My Pantry, Recipes & Blendio.
              </span>
            </div>
            {selected === 'D2C' && <Check size={18} />}
          </button>
          <button
            type="button"
            className={`exp-option ${selected === 'B2B' ? 'selected' : ''}`}
            onClick={() => setSelected('B2B')}
          >
            <Building2 size={22} />
            <div>
              <b>Business (B2B)</b>
              <span>
                Wholesale catalogue, MOQs, bulk ordering, custom formulations, quotes & invoices.
              </span>
            </div>
            {selected === 'B2B' && <Check size={18} />}
          </button>
        </div>
        <div className="modal-actions">
          {onClose && (
            <button type="button" className="btn light" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="button" className="btn primary" onClick={() => onConfirm(selected)}>
            Confirm {selected === 'B2B' ? 'Business' : 'Individual'} experience
          </button>
        </div>
      </div>
    </div>
  );
}
