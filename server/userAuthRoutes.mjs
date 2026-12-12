import crypto from 'node:crypto';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  clearSessionCookie,
  clearUserSessionCookie,
  createAdminSession,
  createUserSession,
  getAuthenticatedAdmin,
  getAuthenticatedUser,
  hashPassword,
  recordAuditLog,
  recordFailedLogin,
  resolveVerifiedCreatorForUser,
  revokeAdminSession,
  revokeUserSession,
  setSessionCookie,
  setUserSessionCookie,
  verifyPassword,
} from './auth.mjs';
import { buildAdminClientPayload, logStaffLoginAttempt } from './staffRbacRoutes.mjs';

function mergeCartItems(existing = [], guest = []) {
  const byKey = new Map();
  for (const item of [...existing, ...guest]) {
    if (!item || item.id === undefined || item.id === null) continue;
    const key = `${item.id}::${item.unit || ''}`;
    if (byKey.has(key)) {
      const prev = byKey.get(key);
      byKey.set(key, { ...prev, qty: Math.max(1, Number(prev.qty || 1) + Number(item.qty || 1)) });
    } else {
      byKey.set(key, { ...item, qty: Math.max(1, Number(item.qty || 1)) });
    }
  }
  return Array.from(byKey.values());
}

function mergeWishlistIds(existing = [], guest = []) {
  const seen = new Set();
  const out = [];
  for (const id of [...existing, ...guest]) {
    const key = String(typeof id === 'object' && id ? id.id : id);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(typeof id === 'object' && id ? id.id : id);
  }
  return out;
}

function getOrInitUserState(db, userId) {
  const row = db.prepare('SELECT * FROM user_state WHERE user_id = ?').get(userId);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO user_state (user_id, cart_json, wishlist_json, pantry_json, blends_json, updated_at) VALUES (?, '[]', '[]', '[]', '[]', ?)"
    ).run(userId, now);
    return { cart: [], wishlist: [], pantry: [], blends: [] };
  }
  return {
    cart: JSON.parse(row.cart_json || '[]'),
    wishlist: JSON.parse(row.wishlist_json || '[]'),
    pantry: JSON.parse(row.pantry_json || '[]'),
    blends: JSON.parse(row.blends_json || '[]'),
  };
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    role: u.role,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    address: u.address || '',
    city: u.city || '',
    pin: u.pin || '',
    businessId: u.businessId || u.business_id || null,
    business: u.business || null,
    isVerifiedCreator: Boolean(u.isVerifiedCreator),
    creatorProfile: u.creatorProfile || null,
  };
}

export async function handleUserAuthAndSync(req, res, pathname, method, db, readBody, sendJson) {
  // ---------------- REGISTER (D2C CUSTOMER OR B2B BUSINESS) ----------------
  if (pathname === '/api/auth/register' && method === 'POST') {
    const b = await readBody(req);
    const name = String(b.name || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const role = b.role === 'b2b' ? 'b2b' : 'customer';

    if (!name) return sendJson(res, 400, { error: 'Full name is required.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: 'Valid email address is required.' });
    if (password.length < 8) return sendJson(res, 400, { error: 'Password must be at least 8 characters.' });

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return sendJson(res, 409, { error: 'An account with this email already exists. Please sign in.' });
    }

    const now = new Date().toISOString();
    const userId = `usr-${crypto.randomBytes(6).toString('hex')}`;
    let businessId = null;
    let business = null;

    if (role === 'b2b') {
      const companyName = String(b.companyName || `${name} Enterprises`).trim();
      businessId = `BIZ-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
      db.prepare(`
        INSERT INTO b2b_businesses (
          id, company_name, business_type, contact_name, email, phone, gstin, fssai, address,
          kyc_status, docs_json, account_status, pricing_tier, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '[]', 'active', 'Pending Verification', ?, ?)
      `).run(
        businessId,
        companyName,
        String(b.businessType || 'HoReCa / Foodservice'),
        name,
        email,
        String(b.phone || ''),
        String(b.gstin || ''),
        String(b.fssai || ''),
        String(b.address || ''),
        now,
        now
      );
      business = db.prepare('SELECT id, company_name, business_type, gstin, fssai, kyc_status, pricing_tier, account_status FROM b2b_businesses WHERE id = ?').get(businessId);
    }

    db.prepare(`
      INSERT INTO users (id, role, name, email, password_hash, phone, address, city, pin, business_id, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      userId, role, name, email, hashPassword(password),
      String(b.phone || ''), String(b.address || ''), String(b.city || ''), String(b.pin || ''),
      businessId, now, now
    );

    // Sync into customers directory for Admin visibility
    db.prepare(`
      INSERT OR IGNORE INTO customers (id, name, email, phone, address, city, pin, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `).run(userId, name, email, String(b.phone || ''), String(b.address || ''), String(b.city || ''), String(b.pin || ''), now);

    // Merge guest cart & wishlist without duplicating products
    const mergedCart = mergeCartItems([], Array.isArray(b.guestCart) ? b.guestCart : []);
    const mergedWishlist = mergeWishlistIds([], Array.isArray(b.guestWishlist) ? b.guestWishlist : []);
    db.prepare(`
      INSERT INTO user_state (user_id, cart_json, wishlist_json, pantry_json, blends_json, updated_at)
      VALUES (?, ?, ?, '[]', '[]', ?)
    `).run(userId, JSON.stringify(mergedCart), JSON.stringify(mergedWishlist), now);

    const session = createUserSession(db, userId, req);
    setUserSessionCookie(res, session.token);

    // Optional cryptographic creator invitation redemption during registration
    let creatorProfile = null;
    const rawInvite = String(b.creatorInviteToken || '').trim();
    if (rawInvite) {
      const tokenHash = crypto.createHash('sha256').update(rawInvite).digest('hex');
      const invitedCreator = db
        .prepare('SELECT * FROM creators WHERE lower(email) = ? AND invite_token_hash = ? AND invite_token_hash != \'\'')
        .get(email, tokenHash);
      if (invitedCreator && invitedCreator.account_status === 'active') {
        db.prepare(
          `UPDATE creators
           SET user_id = ?, verified_email = 1, invitation_status = 'accepted', approval_status = 'approved',
               invite_token_hash = '', last_login_at = ?
           WHERE id = ?`
        ).run(userId, now, invitedCreator.id);
        creatorProfile = resolveVerifiedCreatorForUser(db, userId);
      }
    }

    return sendJson(res, 201, {
      user: sanitizeUser({
        id: userId,
        role,
        name,
        email,
        phone: b.phone || '',
        businessId,
        business,
        isVerifiedCreator: Boolean(creatorProfile),
        creatorProfile,
      }),
      state: { cart: mergedCart, wishlist: mergedWishlist, pantry: [], blends: [] },
    });
  }

  // ---------------- UNIFIED SESSION CHECK (ADMIN, CREATOR, B2B, CUSTOMER) ----------------
  if (pathname === '/api/auth/session' && method === 'GET') {
    const admin = getAuthenticatedAdmin(db, req);
    if (admin) {
      return sendJson(res, 200, {
        authenticated: true,
        accountType: 'admin',
        redirectTo: admin.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard',
        admin: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role: admin.role,
          isStaff: admin.isStaff,
          isSuperAdmin: admin.isSuperAdmin,
          employeeId: admin.employeeId,
          department: admin.department,
          designation: admin.designation,
          roleName: admin.roleName,
          permissions: admin.permissions,
          lastLoginAt: admin.lastLoginAt,
        },
      });
    }
    const user = getAuthenticatedUser(db, req);
    if (user) {
      const state = getOrInitUserState(db, user.id);
      const accountType = user.isVerifiedCreator ? 'creator' : user.role === 'b2b' ? 'b2b' : 'customer';
      const redirectTo = accountType === 'creator' ? '/creator' : '/';
      return sendJson(res, 200, {
        authenticated: true,
        accountType,
        redirectTo,
        user: sanitizeUser(user),
        state,
      });
    }
    return sendJson(res, 200, { authenticated: false, accountType: null, redirectTo: '/' });
  }

  // ---------------- UNIFIED COMMON LOGIN (AUTO-DETECTS ADMIN / CREATOR / B2B / CUSTOMER FROM DB) ----------------
  if (pathname === '/api/auth/login' && method === 'POST') {
    const b = await readBody(req);
    const rawIdentifier = String(b.identifier || b.email || b.phone || '').trim();
    const email = rawIdentifier.toLowerCase();
    const digitsOnly = rawIdentifier.replace(/\D/g, '').slice(-10);
    const isPhoneLogin = Boolean(b.phone || (digitsOnly.length === 10 && !rawIdentifier.includes('@')));
    const password = String(b.password || '');
    const ip = req.socket?.remoteAddress || 'local';
    const rateKey = `user:${ip}:${isPhoneLogin ? digitsOnly : email}`;

    const rl = checkLoginRateLimit(rateKey);
    if (!rl.allowed) {
      return sendJson(res, 429, { error: `Too many failed login attempts. Try again in ${rl.retryAfterSec}s.` });
    }

    // 1. Check authorized Admin / Staff accounts in admin_users (by email, employee ID, or phone)
    let adminRow = db
      .prepare('SELECT * FROM admin_users WHERE lower(email) = ? OR upper(employee_id) = ?')
      .get(email, rawIdentifier.toUpperCase());
    if (!adminRow && isPhoneLogin && digitsOnly.length === 10) {
      const allAdmins = db.prepare('SELECT * FROM admin_users WHERE phone IS NOT NULL AND phone != \'\'').all();
      adminRow = allAdmins.find((a) => String(a.phone || '').replace(/\D/g, '').slice(-10) === digitsOnly) || null;
    }
    if (adminRow) {
      if (!adminRow.active || !verifyPassword(password, adminRow.password_hash)) {
        recordFailedLogin(rateKey);
        logStaffLoginAttempt(db, {
          adminId: adminRow.id,
          email: adminRow.email,
          employeeId: adminRow.employee_id || '',
          status: !adminRow.active ? 'blocked_inactive' : 'failed_password',
          req,
        });
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      clearFailedLogins(rateKey);
      revokeUserSession(db, req);
      revokeAdminSession(db, req);
      const session = createAdminSession(db, adminRow.id, req);
      // Clear any leftover customer cookie and set admin session cookie
      const isProd = process.env.NODE_ENV === 'production';
      const maxAge = 12 * 60 * 60;
      res.setHeader('Set-Cookie', [
        `blendsy_user_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
        `blendsy_admin_sid=${encodeURIComponent(session.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${isProd ? '; Secure' : ''}`,
      ]);
      logStaffLoginAttempt(db, {
        adminId: adminRow.id,
        email: adminRow.email,
        employeeId: adminRow.employee_id || '',
        status: 'success',
        req,
      });
      recordAuditLog(db, adminRow, 'COMMON_ADMIN_LOGIN', 'admin_user', adminRow.id, { ip });
      const adminPayload = buildAdminClientPayload(db, adminRow);
      return sendJson(res, 200, {
        accountType: 'admin',
        redirectTo: adminPayload.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard',
        admin: adminPayload,
        user: null,
      });
    }

    // 2. Check Customer / Verified Creator / B2B accounts in users (by email OR 10-digit mobile number)
    let row = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
    if (!row && isPhoneLogin && digitsOnly.length === 10) {
      const usersWithPhone = db.prepare("SELECT * FROM users WHERE active = 1 AND phone IS NOT NULL AND phone != ''").all();
      const matchingByPhone = usersWithPhone.filter((u) => String(u.phone || '').replace(/\D/g, '').slice(-10) === digitsOnly);
      row = matchingByPhone.find((u) => verifyPassword(password, u.password_hash)) || matchingByPhone[0] || null;
    }
    if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
      recordFailedLogin(rateKey);
      return sendJson(res, 401, { error: isPhoneLogin ? 'Invalid mobile number or password.' : 'Invalid email or password.' });
    }

    clearFailedLogins(rateKey);

    // Rotate any prior cookies cleanly (clear any old admin cookie too)
    revokeAdminSession(db, req);
    revokeUserSession(db, req);
    const session = createUserSession(db, row.id, req);
    const isProd = process.env.NODE_ENV === 'production';
    const userMaxAge = 7 * 24 * 60 * 60;
    res.setHeader('Set-Cookie', [
      `blendsy_admin_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
      `blendsy_user_sid=${encodeURIComponent(session.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${userMaxAge}${isProd ? '; Secure' : ''}`,
    ]);

    // Merge guest cart & wishlist without duplicates
    const prevState = getOrInitUserState(db, row.id);
    const mergedCart = mergeCartItems(prevState.cart, Array.isArray(b.guestCart) ? b.guestCart : []);
    const mergedWishlist = mergeWishlistIds(prevState.wishlist, Array.isArray(b.guestWishlist) ? b.guestWishlist : []);
    db.prepare('UPDATE user_state SET cart_json = ?, wishlist_json = ?, updated_at = ? WHERE user_id = ?').run(
      JSON.stringify(mergedCart),
      JSON.stringify(mergedWishlist),
      new Date().toISOString(),
      row.id
    );

    const business = row.business_id
      ? db.prepare('SELECT id, company_name, business_type, gstin, fssai, kyc_status, pricing_tier, account_status FROM b2b_businesses WHERE id = ?').get(row.business_id)
      : null;

    const creatorProfile = resolveVerifiedCreatorForUser(db, row.id);
    if (creatorProfile) {
      db.prepare('UPDATE creators SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), creatorProfile.id);
    }

    const accountType = creatorProfile ? 'creator' : row.role === 'b2b' ? 'b2b' : 'customer';
    const redirectTo = accountType === 'creator' ? '/creator' : '/';

    return sendJson(res, 200, {
      accountType,
      redirectTo,
      user: sanitizeUser({
        ...row,
        businessId: row.business_id,
        business,
        isVerifiedCreator: Boolean(creatorProfile),
        creatorProfile,
      }),
      state: { ...prevState, cart: mergedCart, wishlist: mergedWishlist },
    });
  }

  // ---------------- LOGOUT (CLEARS BOTH USER & ADMIN SESSIONS CLEANLY) ----------------
  if (pathname === '/api/auth/logout' && method === 'POST') {
    revokeUserSession(db, req);
    revokeAdminSession(db, req);
    res.setHeader('Set-Cookie', [
      'blendsy_user_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
      'blendsy_admin_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
    ]);
    return sendJson(res, 200, { ok: true });
  }

  // ---------------- CURRENT SESSION ----------------
  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Not authenticated.' });
    const state = getOrInitUserState(db, user.id);
    return sendJson(res, 200, { user: sanitizeUser(user), state });
  }

  // ---------------- PROFILE UPDATE ----------------
  if (pathname === '/api/auth/profile' && method === 'PATCH') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const b = await readBody(req);
    const now = new Date().toISOString();
    const nextName = b.name !== undefined ? String(b.name).trim() || user.name : user.name;
    db.prepare('UPDATE users SET name = ?, phone = ?, address = ?, city = ?, pin = ?, updated_at = ? WHERE id = ?').run(
      nextName,
      b.phone ?? user.phone,
      b.address ?? user.address,
      b.city ?? user.city,
      b.pin ?? user.pin,
      now,
      user.id
    );
    db.prepare('UPDATE customers SET name = ?, phone = ?, address = ?, city = ?, pin = ? WHERE id = ?').run(
      nextName,
      b.phone ?? user.phone,
      b.address ?? user.address,
      b.city ?? user.city,
      b.pin ?? user.pin,
      user.id
    );
    return sendJson(res, 200, { ok: true });
  }

  // ---------------- ACCOUNT DELETION ----------------
  if (pathname === '/api/auth/account' && method === 'DELETE') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const b = await readBody(req);
    const full = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
    if (!full || !verifyPassword(String(b.password || ''), full.password_hash)) {
      return sendJson(res, 400, { error: 'Valid password confirmation is required to delete account.' });
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    clearUserSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  // ---------------- PASSWORD RESET (ENUMERATION-SAFE) ----------------
  if (pathname === '/api/auth/forgot-password' && method === 'POST') {
    const b = await readBody(req);
    const email = String(b.email || '').trim().toLowerCase();
    const row = db.prepare('SELECT id FROM users WHERE email = ? AND active = 1').get(email);
    let devResetToken = undefined;
    if (row) {
      const token = crypto.randomBytes(24).toString('hex');
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
      db.prepare('INSERT INTO password_resets (token, user_id, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)').run(
        token, row.id, expiresAt, now.toISOString()
      );
      if (process.env.NODE_ENV !== 'production') {
        devResetToken = token;
      }
    }
    // Always return identical generic message to prevent account enumeration
    return sendJson(res, 200, {
      ok: true,
      message: 'If an account exists for that email, password reset instructions have been generated.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  }

  if (pathname === '/api/auth/reset-password' && method === 'POST') {
    const b = await readBody(req);
    const token = String(b.token || '').trim();
    const newPassword = String(b.newPassword || '');
    if (!token || newPassword.length < 8) {
      return sendJson(res, 400, { error: 'Valid reset token and new password (8+ chars) required.' });
    }
    const rec = db.prepare('SELECT * FROM password_resets WHERE token = ? AND used = 0').get(token);
    if (!rec || new Date(rec.expires_at).getTime() <= Date.now()) {
      return sendJson(res, 400, { error: 'Reset token is invalid or expired.' });
    }
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      new Date().toISOString(),
      rec.user_id
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(token);
    // Invalidate all existing sessions on password change
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(rec.user_id);
    clearUserSessionCookie(res);
    return sendJson(res, 200, { ok: true, message: 'Password updated securely. Please sign in.' });
  }

  // ---------------- CUSTOMER STATE SYNC (STRICTLY USER-ISOLATED) ----------------
  if (pathname === '/api/customer/state' && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    return sendJson(res, 200, { state: getOrInitUserState(db, user.id) });
  }

  if (pathname === '/api/customer/state' && method === 'PUT') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const b = await readBody(req);
    const prev = getOrInitUserState(db, user.id);
    const nextCart = Array.isArray(b.cart) ? b.cart : prev.cart;
    const nextWishlist = Array.isArray(b.wishlist) ? b.wishlist : prev.wishlist;
    const nextPantry = Array.isArray(b.pantry) ? b.pantry : prev.pantry;
    const nextBlends = Array.isArray(b.blends) ? b.blends : prev.blends;
    db.prepare(`
      UPDATE user_state
      SET cart_json = ?, wishlist_json = ?, pantry_json = ?, blends_json = ?, updated_at = ?
      WHERE user_id = ?
    `).run(
      JSON.stringify(nextCart),
      JSON.stringify(nextWishlist),
      JSON.stringify(nextPantry),
      JSON.stringify(nextBlends),
      new Date().toISOString(),
      user.id
    );
    return sendJson(res, 200, { ok: true });
  }

  // ---------------- CUSTOMER ORDER PRIVACY (STRICT OWNERSHIP) ----------------
  if (pathname === '/api/customer/orders' && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const rows = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC').all(user.id);
    const orders = rows.map((o) => ({
      ...o,
      items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id),
    }));
    return sendJson(res, 200, { orders });
  }

  const custOrderMatch = pathname.match(/^\/api\/customer\/orders\/([^/]+)$/);
  if (custOrderMatch && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const id = decodeURIComponent(custOrderMatch[1]);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) return sendJson(res, 404, { error: 'Order not found.' });
    if (order.customer_id !== user.id) {
      return sendJson(res, 403, { error: 'Forbidden: you cannot access another customer\'s order.' });
    }
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    return sendJson(res, 200, { order: { ...order, items } });
  }

  // ---------------- B2B STRICT RBAC & BUSINESS ISOLATION ----------------
  if (pathname === '/api/b2b/me/pricing' && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    if (user.role !== 'b2b' || !user.business) {
      return sendJson(res, 403, { error: 'Forbidden: B2B business account required.' });
    }
    if (user.business.kyc_status !== 'approved' || user.business.account_status !== 'active') {
      return sendJson(res, 403, {
        error: 'Business verification pending. Approved KYC is required for wholesale tier pricing.',
        kycStatus: user.business.kyc_status,
      });
    }
    const products = db
      .prepare('SELECT id, sku, name, kind, wholesale_price, moq_kg, tier25_price, tier50_price FROM products WHERE published = 1 ORDER BY id ASC')
      .all();
    return sendJson(res, 200, {
      business: user.business,
      pricingTier: user.business.pricing_tier,
      products,
    });
  }

  if (pathname === '/api/b2b/me/requests' && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    if (user.role !== 'b2b' || !user.businessId) {
      return sendJson(res, 403, { error: 'Forbidden: B2B business account required.' });
    }
    const requests = db
      .prepare('SELECT * FROM b2b_requests WHERE business_id = ? ORDER BY created_at DESC')
      .all(user.businessId)
      .map((r) => ({ ...r, payload: JSON.parse(r.payload_json || '{}'), negotiations: JSON.parse(r.negotiation_json || '[]') }));
    return sendJson(res, 200, { requests });
  }

  if (pathname === '/api/b2b/me/requests' && method === 'POST') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    if (user.role !== 'b2b' || !user.businessId) {
      return sendJson(res, 403, { error: 'Forbidden: B2B business account required.' });
    }
    const b = await readBody(req);
    const id = `B2B-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO b2b_requests (
        id, request_type, business_name, contact_email, title,
        payload_json, status, pipeline_stage, business_id, user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Submitted', 'New enquiry', ?, ?, ?, ?)
    `).run(
      id,
      String(b.requestType || 'RFQ'),
      user.business?.company_name || user.name,
      user.email,
      String(b.title || b.productName || 'Wholesale Spice RFQ'),
      JSON.stringify(b),
      user.businessId,
      user.id,
      now,
      now
    );
    return sendJson(res, 201, { id, businessId: user.businessId });
  }

  const b2bReqMatch = pathname.match(/^\/api\/b2b\/me\/requests\/([^/]+)$/);
  if (b2bReqMatch && method === 'GET') {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    if (user.role !== 'b2b' || !user.businessId) {
      return sendJson(res, 403, { error: 'Forbidden: B2B business account required.' });
    }
    const id = decodeURIComponent(b2bReqMatch[1]);
    const row = db.prepare('SELECT * FROM b2b_requests WHERE id = ?').get(id);
    if (!row) return sendJson(res, 404, { error: 'Request not found.' });
    if (row.business_id !== user.businessId) {
      return sendJson(res, 403, { error: 'Forbidden: you cannot access another business\'s private RFQ.' });
    }
    return sendJson(res, 200, { request: row });
  }

  // ---------------- USER-SCOPED NOTIFICATIONS CENTRE ----------------
  if (pathname === '/api/notifications' || pathname === '/api/notifications/mark-all-read' || /^\/api\/notifications\/[^/]+\/read$/.test(pathname)) {
    const user = getAuthenticatedUser(db, req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });

    db.exec(`
      CREATE TABLE IF NOT EXISTS user_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'general',
        destination TEXT DEFAULT '',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `);

    if (pathname === '/api/notifications' && method === 'GET') {
      let rows = db
        .prepare('SELECT * FROM user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
        .all(user.id);

      // Seed initial user-specific notifications on first visit so inbox is meaningful & live
      if (rows.length === 0) {
        const now = Date.now();
        const seed = [
          {
            id: `NTF-${user.id.slice(-6)}-1`,
            title: 'Fresh Harvest Lots Now Live',
            description: 'Use code BLENDSY10 for 10% off D2C spice jars milled from new Malabar and Guntur harvests.',
            type: 'offer',
            destination: 'Explore',
            is_read: 0,
            created_at: new Date(now - 1000 * 60 * 18).toISOString(),
          },
          {
            id: `NTF-${user.id.slice(-6)}-2`,
            title: 'Craft Your Signature Masala in Blend Lab',
            description: 'Mix whole and ground spices by the gram and preview your glass jar or stand-up pouch.',
            type: 'blend',
            destination: 'Blend Lab',
            is_read: 0,
            created_at: new Date(now - 1000 * 60 * 90).toISOString(),
          },
          {
            id: `NTF-${user.id.slice(-6)}-3`,
            title: 'Explore Fresh Gallery — From the Earth, Full of Flavour',
            description: 'Follow the visual journey of spices from sunlit plantations and harvests to your kitchen.',
            type: 'general',
            destination: 'Fresh Gallery',
            is_read: 1,
            created_at: new Date(now - 1000 * 60 * 60 * 14).toISOString(),
          },
        ];
        const ins = db.prepare(
          'INSERT OR IGNORE INTO user_notifications (id, user_id, title, description, type, destination, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        for (const s of seed) {
          ins.run(s.id, user.id, s.title, s.description, s.type, s.destination, s.is_read, s.created_at);
        }
        rows = db
          .prepare('SELECT * FROM user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
          .all(user.id);
      }

      const notifications = rows.map((r) => ({ ...r, is_read: Boolean(r.is_read) }));
      const unreadCount = notifications.filter((n) => !n.is_read).length;
      return sendJson(res, 200, { notifications, unreadCount });
    }

    if (pathname === '/api/notifications' && method === 'POST') {
      const b = await readBody(req);
      const title = String(b.title || 'Blendsy Update').trim();
      const description = String(b.description || b.text || '').trim();
      if (!description) return sendJson(res, 400, { error: 'Notification description required.' });
      const id = `NTF-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex')}`;
      const createdAt = new Date().toISOString();
      const type = ['order', 'blend', 'offer', 'general'].includes(b.type) ? b.type : 'general';
      const destination = String(b.destination || '').trim();
      db.prepare(
        'INSERT INTO user_notifications (id, user_id, title, description, type, destination, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
      ).run(id, user.id, title, description, type, destination, createdAt);
      return sendJson(res, 201, {
        notification: { id, user_id: user.id, title, description, type, destination, is_read: false, created_at: createdAt },
      });
    }

    if (pathname === '/api/notifications/mark-all-read' && method === 'POST') {
      db.prepare('UPDATE user_notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
      return sendJson(res, 200, { ok: true, unreadCount: 0 });
    }

    const readMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
    if (readMatch && method === 'PATCH') {
      const id = decodeURIComponent(readMatch[1]);
      db.prepare('UPDATE user_notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, user.id);
      const unreadRow = db.prepare('SELECT COUNT(*) AS c FROM user_notifications WHERE user_id = ? AND is_read = 0').get(user.id);
      return sendJson(res, 200, { ok: true, id, unreadCount: Number(unreadRow?.c || 0) });
    }
  }

  return null;
}
