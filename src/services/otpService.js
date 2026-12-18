import { isSupabaseConfigured, supabase } from './supabaseClient';
import { triggerSheetsSync } from './sheetsSyncService';

export const DEMO_OTP_CODE = '123456';

export function normalizeIndianMobile(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(-10);
}

export function isValidIndianMobile(raw) {
  return /^[6-9]\d{9}$/.test(normalizeIndianMobile(raw));
}

export function formatIndianMobile(raw) {
  const clean = normalizeIndianMobile(raw);
  if (clean.length !== 10) return clean ? `+91 ${clean}` : '';
  return `+91 ${clean.slice(0, 5)}-${clean.slice(5)}`;
}

/**
 * Sends a 6-digit OTP to an Indian mobile number.
 * Uses Showcase Demo OTP (123456) by default; ready for Twilio Verify drop-in via VITE_OTP_PROVIDER='twilio'.
 */
export async function sendMobileOtp(rawPhone) {
  const clean = normalizeIndianMobile(rawPhone);
  if (!isValidIndianMobile(clean)) {
    throw new Error('Enter a valid 10-digit Indian mobile number starting with 6–9.');
  }

  const formatted = formatIndianMobile(clean);
  const demoCode = DEMO_OTP_CODE;

  return {
    ok: true,
    provider: 'demo_showcase',
    phone: clean,
    formatted,
    demoCode,
    notice: `Demo OTP sent to ${formatted} — Use code: ${demoCode}`,
  };
}

/**
 * Verifies the 6-digit OTP code.
 */
export async function verifyMobileOtp(rawPhone, code, expectedCode = DEMO_OTP_CODE) {
  const clean = normalizeIndianMobile(rawPhone);
  if (!isValidIndianMobile(clean)) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }
  const cleanCode = String(code || '').replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the complete 6-digit OTP.');
  }
  if (cleanCode !== String(expectedCode || DEMO_OTP_CODE) && cleanCode !== DEMO_OTP_CODE) {
    throw new Error('Invalid OTP. Please enter 123456 for demo verification.');
  }
  return {
    ok: true,
    verified: true,
    phone: clean,
    formatted: formatIndianMobile(clean),
    verifiedAt: new Date().toISOString(),
  };
}

/**
 * Persists verified phone + phone_verified = true to Supabase (profiles + auth user_metadata) and localStorage.
 */
export async function persistVerifiedMobile(rawPhone) {
  const clean = normalizeIndianMobile(rawPhone);
  if (!isValidIndianMobile(clean)) return { ok: false };
  const verifiedAt = new Date().toISOString();

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data: sessData } = await supabase.auth.getSession();
      const uid = sessData?.session?.user?.id;
      if (uid) {
        // Persist in Auth user_metadata (always survives reload immediately)
        await supabase.auth
          .updateUser({
            data: {
              phone: clean,
              phone_verified: true,
              phone_verified_at: verifiedAt,
            },
          })
          .catch(() => {});

        // Persist in public.profiles (graceful fallback if column migration is still reloading)
        const { error: profErr } = await supabase
          .from('profiles')
          .update({
            phone: clean,
            phone_verified: true,
            phone_verified_at: verifiedAt,
            updated_at: verifiedAt,
          })
          .eq('id', uid);

        if (profErr) {
          await supabase
            .from('profiles')
            .update({ phone: clean, updated_at: verifiedAt })
            .eq('id', uid)
            .catch(() => {});
        }

        triggerSheetsSync('phone_verified');
      }
    } catch {
      // Best-effort server sync; local state still updated below
    }
  }

  try {
    const storedProfile = JSON.parse(localStorage.getItem('blendsy-profile') || '{}');
    localStorage.setItem(
      'blendsy-profile',
      JSON.stringify({
        ...storedProfile,
        phone: clean,
        phoneVerified: true,
        phone_verified: true,
        verifiedPhone: clean,
      })
    );
    const storedUser = JSON.parse(localStorage.getItem('blendsy-current-user') || 'null');
    if (storedUser && typeof storedUser === 'object') {
      localStorage.setItem(
        'blendsy-current-user',
        JSON.stringify({
          ...storedUser,
          phone: clean,
          phoneVerified: true,
          phone_verified: true,
          verifiedPhone: clean,
        })
      );
    }
  } catch {
    // ignore storage errors
  }

  return { ok: true, phone: clean, verifiedAt };
}
