import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  Calendar,
  ChefHat,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FileText,
  FlaskConical,
  Headphones,
  Layers,
  LayoutDashboard,
  Leaf,
  Lock,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Shield,
  ShoppingCart,
  Tag,
  TrendingUp,
  Truck,
  Users,
  X,
} from 'lucide-react';
import './admin.css';
import blendsyHeaderMark from '../assets/blendsy-header-mark.png?inline';
import { adminFetch, inr } from './adminApi';
import { SHOWCASE_ROLES } from '../components/AuthAndOnboarding';
import { triggerSheetsSync } from '../services/sheetsSyncService';
import {
  hydrateSupabaseSession,
  invokeEdgeFunction,
  isSupabaseConfigured,
  logUserSheetEvent,
  signOutSupabaseWithSync,
  supabase,
} from '../services/supabaseClient';
const AdminDashboardView = lazy(() => import('./AdminDashboardView').then((m) => ({ default: m.AdminDashboardView })));
const AdminContentStudio = lazy(() => import('./AdminContentStudio').then((m) => ({ default: m.AdminContentStudio })));
const AdminStaffManagement = lazy(() => import('./AdminStaffManagement').then((m) => ({ default: m.AdminStaffManagement })));
const StaffDashboardView = lazy(() => import('./StaffDashboardView').then((m) => ({ default: m.StaffDashboardView })));
const AdminSubscriptions = lazy(() => import('./AdminSubscriptions').then((m) => ({ default: m.AdminSubscriptions })));
const AdminCreatorHub = lazy(() => import('./AdminCreatorHub').then((m) => ({ default: m.AdminCreatorHub })));
const AdminEditorialCms = lazy(() => import('./AdminEditorialCms').then((m) => ({ default: m.AdminEditorialCms })));
const AdminAddProduct = lazy(() => import('./AdminAddProduct').then((m) => ({ default: m.AdminAddProduct })));
const AdminAnalyticsWorkspace = lazy(() => import('./AdminAnalyticsReports').then((m) => ({ default: m.AdminAnalyticsWorkspace })));
const AdminReportsWorkspace = lazy(() => import('./AdminAnalyticsReports').then((m) => ({ default: m.AdminReportsWorkspace })));
const AdminCustomerIntelligenceView = lazy(() => import('./AdminBIViews').then((m) => ({ default: m.AdminCustomerIntelligenceView })));
const AdminDailySalesView = lazy(() => import('./AdminBIViews').then((m) => ({ default: m.AdminDailySalesView })));
const AdminProductPerformanceView = lazy(() => import('./AdminBIViews').then((m) => ({ default: m.AdminProductPerformanceView })));
const AdminRevenueAnalyticsView = lazy(() => import('./AdminBIViews').then((m) => ({ default: m.AdminRevenueAnalyticsView })));
import { AdminInventory, AdminOrders, AdminProducts } from './AdminCoreModules';
import {
  AdminB2B,
  AdminBlends,
  AdminCreators,
  AdminCustomers,
  AdminOffers,
  AdminPayments,
  AdminQuality,
  AdminReports,
  AdminSettings,
  AdminSupport,
} from './AdminBusinessModules';

const NAV_GROUPS = [
  {
    section: 'OVERVIEW',
    items: [
      { path: '/admin/staff-dashboard', label: 'My Workspace', Icon: LayoutDashboard, moduleKey: null, showForStaff: true },
      { path: '/admin/dashboard', label: 'Dashboard', Icon: LayoutDashboard, moduleKey: 'dashboard' },
    ],
  },
  {
    section: 'SALES',
    items: [
      { path: '/admin/orders', label: 'Orders', Icon: ShoppingCart, moduleKey: 'orders' },
      { path: '/admin/daily-sales', label: 'Daily Sales', Icon: Calendar, moduleKey: 'sales' },
      { path: '/admin/revenue', label: 'Revenue Analytics', Icon: TrendingUp, moduleKey: 'sales' },
      { path: '/admin/payments', label: 'Payments & Refunds', Icon: CreditCard, badgeKey: 'pendingRefunds', moduleKey: 'sales' },
      { path: '/admin/subscriptions', label: 'Subscriptions', Icon: Calendar, moduleKey: 'sales' },
      { path: '/admin/shipping', label: 'Shipping', Icon: Truck, moduleKey: 'orders' },
    ],
  },
  {
    section: 'PRODUCTS',
    items: [
      { path: '/admin/products', label: 'Products', Icon: Package, badgeKey: 'lowStockProducts', moduleKey: 'products' },
      { path: '/admin/add-product', label: 'Add Product', Icon: Plus, moduleKey: 'products' },
      { path: '/admin/inventory', label: 'Inventory', Icon: Boxes, badgeKey: 'lowStockIngredients', moduleKey: 'inventory' },
      { path: '/admin/ingredients', label: 'Ingredients', Icon: Leaf, moduleKey: 'raw_materials' },
      { path: '/admin/product-performance', label: 'Product Performance', Icon: BarChart3, moduleKey: 'products' },
      { path: '/admin/blends', label: 'Custom Blends', Icon: FlaskConical, badgeKey: 'pendingBlends', moduleKey: 'blend_lab' },
      { path: '/admin/quality', label: 'Quality & COA', Icon: Award, badgeKey: 'batchesMissingCoa', moduleKey: 'production' },
    ],
  },
  {
    section: 'CUSTOMERS & B2B',
    items: [
      { path: '/admin/customers', label: 'Customer Directory', Icon: Users, moduleKey: 'customers' },
      { path: '/admin/customer-analytics', label: 'Customer Analytics', Icon: TrendingUp, moduleKey: 'customers' },
      { path: '/admin/b2b', label: 'B2B Businesses', Icon: Building2, badgeKey: 'pendingB2bKyc', moduleKey: 'customers' },
      { path: '/admin/rfqs', label: 'RFQs & Quotations', Icon: FileText, badgeKey: 'pendingRfqs', moduleKey: 'customers' },
      { path: '/admin/creators', label: 'Creators', Icon: ChefHat, badgeKey: 'pendingCreators', moduleKey: 'recipes' },
    ],
  },
  {
    section: 'MARKETING',
    items: [
      { path: '/admin/content', label: 'Content Studio', Icon: Layers, moduleKey: 'settings' },
      { path: '/admin/editorial', label: 'Editorial Lookbook', Icon: FileText, moduleKey: 'settings' },
      { path: '/admin/offers', label: 'Promotions & Discounts', Icon: Tag, moduleKey: 'sales' },
    ],
  },
  {
    section: 'INSIGHTS',
    items: [
      { path: '/admin/analytics', label: 'Business Analytics', Icon: TrendingUp, moduleKey: 'analytics' },
      { path: '/admin/reports', label: 'Reports & Exports', Icon: BarChart3, moduleKey: 'reports' },
    ],
  },
  {
    section: 'SYSTEM',
    items: [
      { path: '/admin/support', label: 'Support Centre', Icon: Headphones, badgeKey: 'openTickets', moduleKey: 'notifications' },
      { path: '/admin/staff', label: 'Staff & Permissions', Icon: Shield, moduleKey: 'staff_management' },
      { path: '/admin/logs', label: 'Activity Logs', Icon: ClipboardList, moduleKey: 'staff_management' },
      { path: '/admin/settings', label: 'Settings', Icon: Settings, moduleKey: 'settings' },
    ],
  },
];

const ROUTE_MODULE_MAP = Object.fromEntries(
  NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.path, i.moduleKey]))
);

function canViewModule(user, moduleKey) {
  if (!user) return false;
  if (!moduleKey) return true;
  if (user.isSuperAdmin || (user.role === 'super_admin' && !user.isStaff)) return true;
  return Boolean(user.permissions?.[moduleKey]?.view);
}

function canAccessRoute(user, path) {
  if (!user) return false;
  if (user.isSuperAdmin || (user.role === 'super_admin' && !user.isStaff)) return true;
  if (path === '/admin/staff-dashboard') return true;
  if (path === '/admin' || path === '/admin/') return canViewModule(user, 'dashboard');
  if (!(path in ROUTE_MODULE_MAP)) return false;
  return canViewModule(user, ROUTE_MODULE_MAP[path]);
}

function AdminLoginScreen({ onLoggedIn, initialMode = 'admin' }) {
  const [mode, setMode] = useState(initialMode);
  const [showManualForm, setShowManualForm] = useState(false);
  const [activeShowcaseId, setActiveShowcaseId] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleShowcaseCard = async (rc) => {
    if (loading || activeShowcaseId) return;
    setError('');
    setActiveShowcaseId(rc.id);
    setLoading(true);
    try {
      if (!isSupabaseConfigured() || !supabase) {
        throw new Error('Supabase build variables are not configured.');
      }
      const { data: sbData, error: sbErr } = await supabase.auth.signInWithPassword({
        email: rc.email,
        password: rc.password,
      });
      if (sbErr || !sbData?.session) {
        throw new Error(sbErr?.message || `Unable to sign in as ${rc.title}.`);
      }
      await logUserSheetEvent('USER_LOGIN', sbData.user.id);
      try {
        sessionStorage.setItem('blendsy_tab_verified', '1');
      } catch {
        // ignore
      }
      const hydrated = await hydrateSupabaseSession(sbData.session);
      if (rc.id === 'admin') {
        onLoggedIn(hydrated.admin || hydrated.user, 'admin');
        return;
      }
      localStorage.setItem('blendsy-mode', rc.id === 'creator' ? 'CREATOR' : 'D2C');
      window.location.assign(rc.targetPath);
    } catch (err) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setActiveShowcaseId('');
      setLoading(false);
    }
  };

  const switchMode = (next) => {
    setMode(next);
    setError('');
    const nextUrl = next === 'staff' ? '/admin/staff-login' : '/admin/login';
    if (window.location.pathname !== nextUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isSupabaseConfigured() && supabase) {
        let loginEmail = identifier.trim().toLowerCase();
        if (mode === 'staff' && !loginEmail.includes('@')) {
          const resolved = await invokeEdgeFunction('auth-hooks/resolve-employee-id', {
            method: 'POST',
            body: { identifier: identifier.trim() },
          });
          loginEmail = String(resolved?.email || '').trim().toLowerCase();
        }
        if (!loginEmail) throw new Error('Valid work email or Employee ID is required.');

        const { data: sbData, error: sbErr } = await supabase.auth.signInWithPassword({
          email: loginEmail,
          password,
        });
        if (sbErr || !sbData?.session) {
          throw new Error(sbErr?.message || 'Invalid credentials.');
        }

        const hydrated = await hydrateSupabaseSession(sbData.session);
        if (!hydrated.authenticated || hydrated.accountType !== 'admin') {
          await supabase.auth.signOut().catch(() => {});
          throw new Error('This account does not have Administrator or Staff portal privileges.');
        }

        await logUserSheetEvent('USER_LOGIN', sbData.user.id);
        invokeEdgeFunction('auth-hooks/log-login', {
          method: 'POST',
          token: sbData.session.access_token,
          body: {},
        }).catch(() => {});

        try {
          sessionStorage.setItem('blendsy_tab_verified', '1');
        } catch {
          // ignore
        }
        onLoggedIn(hydrated.admin || hydrated.user, mode);
        return;
      }

      const endpoint = mode === 'staff' ? '/api/admin/auth/staff-login' : '/api/admin/auth/login';
      const payload = mode === 'staff'
        ? { identifier: identifier.trim(), password }
        : { email: identifier.trim(), password };
      const res = await adminFetch(endpoint, {
        method: 'POST',
        body: payload,
      });
      try {
        sessionStorage.setItem('blendsy_tab_verified', '1');
      } catch {
        // ignore
      }
      onLoggedIn(res.admin, mode);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login-shell">
      <form className="admin-login-card" onSubmit={handleSubmit}>
        <div className="admin-login-brand">
          <img src="/products/blendsy-logo.png" alt="Blendsy" />
          <span className="admin-badge-private">{showManualForm ? (mode === 'staff' ? 'Staff Portal' : 'Private Admin') : 'Default Login'}</span>
        </div>

        {!showManualForm ? (
          <div>
            <h1>Blendsy Default Login</h1>
            <p>Select a workspace role below to enter Admin, Creator, or Customer portal instantly.</p>
            {error && (
              <div style={{ background: '#fdeae6', color: '#a62b1c', padding: '9px 12px', borderRadius: 8, fontSize: 12.5, marginBottom: 14 }}>
                {error}
              </div>
            )}
            <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
              {SHOWCASE_ROLES.map((rc) => {
                const isBusy = activeShowcaseId === rc.id;
                const IconComp = rc.Icon;
                return (
                  <button
                    key={rc.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleShowcaseCard(rc)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: 11,
                      border: isBusy ? '1.5px solid #9e331f' : '1px solid #e4d9c8',
                      background: isBusy ? '#fdf4f2' : '#fcf9f4',
                      cursor: loading ? 'wait' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 11,
                    }}
                  >
                    <span
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 9,
                        background: rc.id === 'admin' ? '#2b1d14' : rc.id === 'creator' ? '#9e331f' : '#416b60',
                        color: '#fff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <IconComp size={17} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#2b1d14' }}>
                        {isBusy ? rc.loadingText : rc.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#735e50' }}>{rc.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div style={{ textAlign: 'center', paddingTop: 8, borderTop: '1px solid #efe6da' }}>
              <button
                type="button"
                onClick={() => { setShowManualForm(true); setError(''); }}
                style={{ background: 'none', border: 0, color: '#9e331f', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
              >
                Use email &amp; password instead (Archived)
              </button>
            </div>
          </div>
        ) : (
        <>
        <div style={{ textAlign: 'center', marginBottom: 10 }}>
          <button
            type="button"
            onClick={() => { setShowManualForm(false); setError(''); }}
            style={{ background: 'none', border: 0, color: '#9e331f', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            ← Back to Default Login cards
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: '#f5efe6', padding: 4, borderRadius: 10, marginBottom: 16 }}>
          <button
            type="button"
            onClick={() => switchMode('admin')}
            style={{
              border: 0,
              borderRadius: 7,
              padding: '8px 10px',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'admin' ? '#fff' : 'transparent',
              color: mode === 'admin' ? '#2b1d14' : '#735e50',
              boxShadow: mode === 'admin' ? '0 1px 4px rgba(43,29,20,0.08)' : 'none',
            }}
          >
            Admin Login
          </button>
          <button
            type="button"
            onClick={() => switchMode('staff')}
            style={{
              border: 0,
              borderRadius: 7,
              padding: '8px 10px',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'staff' ? '#fff' : 'transparent',
              color: mode === 'staff' ? '#9e331f' : '#735e50',
              boxShadow: mode === 'staff' ? '0 1px 4px rgba(43,29,20,0.08)' : 'none',
            }}
          >
            Staff Login
          </button>
        </div>

        <h1>{mode === 'staff' ? 'Blendsy Staff Workspace' : 'Blendsy Admin Portal'}</h1>
        <p>
          {mode === 'staff'
            ? 'Sign in with your Employee ID or work email. Your workspace loads only the modules assigned to your role.'
            : 'Authorised administrators only. All sessions and actions are verified server-side and audit logged.'}
        </p>
        {error && (
          <div style={{ background: '#fdeae6', color: '#a62b1c', padding: '9px 12px', borderRadius: 8, fontSize: 12.5, marginBottom: 14 }}>
            {error}
          </div>
        )}
        <div className="admin-field" style={{ marginBottom: 12 }}>
          <label htmlFor="admin-email">{mode === 'staff' ? 'Employee ID or Work Email' : 'Administrator Email'}</label>
          <input
            id="admin-email"
            type={mode === 'staff' ? 'text' : 'email'}
            autoComplete="username"
            placeholder={mode === 'staff' ? 'EMP-2026-001 or staff@blendsy.in' : 'connect.blendsy@gmail.com'}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
        </div>
        <div className="admin-field" style={{ marginBottom: 18 }}>
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button type="submit" className="admin-btn primary" style={{ width: '100%', minHeight: 42 }} disabled={loading}>
          <Lock size={15} /> {loading ? 'Verifying session...' : mode === 'staff' ? 'Sign in to Staff Workspace' : 'Sign in to Admin Portal'}
        </button>
        </>
        )}
      </form>
    </div>
  );
}

export function AdminApp({ onGlobalLogout, initialAdmin = null } = {}) {
  const [route, setRoute] = useState(() => window.location.pathname || '/admin');
  const [admin, setAdmin] = useState(initialAdmin);
  const [checking, setChecking] = useState(!initialAdmin);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [alertCounts, setAlertCounts] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [focusOrderId, setFocusOrderId] = useState(null);
  const [promoteProduct, setPromoteProduct] = useState(null);
  const searchTimer = useRef(null);
  const mainRef = useRef(null);

  const navigate = (nextPath, opts = {}) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setFocusOrderId(opts?.orderId || null);
    setRoute(nextPath);
    setMobileOpen(false);
    setShowNotifs(false);
    setShowProfileMenu(false);
    setSearchResults(null);
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/admin');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (isSupabaseConfigured()) {
      hydrateSupabaseSession()
        .then((res) => {
          if (!res?.authenticated || res.accountType !== 'admin') {
            throw new Error('Not signed in as admin.');
          }
          const u = res.admin || res.user;
          setAdmin(u);
          const curPath = window.location.pathname;
          if (curPath === '/admin' || curPath === '/admin/' || curPath === '/admin/login' || curPath === '/admin/staff-login') {
            const defaultDest = u.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard';
            window.history.replaceState({}, '', defaultDest);
            setRoute(defaultDest);
          }
        })
        .catch(() => {
          setAdmin(null);
          const curPath = window.location.pathname;
          if (curPath !== '/admin/login' && curPath !== '/admin/staff-login') {
            window.history.replaceState({}, '', '/admin/login');
            setRoute('/admin/login');
          }
        })
        .finally(() => setChecking(false));
      return;
    }

    adminFetch('/api/admin/auth/me')
      .then((res) => {
        const u = res.admin;
        setAdmin(u);
        const curPath = window.location.pathname;
        if (curPath === '/admin' || curPath === '/admin/' || curPath === '/admin/login' || curPath === '/admin/staff-login') {
          const defaultDest = u.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard';
          window.history.replaceState({}, '', defaultDest);
          setRoute(defaultDest);
        }
        if (canViewModule(u, 'dashboard')) {
          adminFetch('/api/admin/dashboard?range=30d&channel=ALL')
            .then((d) => setAlertCounts(d.alerts || {}))
            .catch(() => { });
        }
      })
      .catch(() => {
        setAdmin(null);
        const curPath = window.location.pathname;
        if (curPath !== '/admin/login' && curPath !== '/admin/staff-login') {
          window.history.replaceState({}, '', '/admin/login');
          setRoute('/admin/login');
        }
      })
      .finally(() => setChecking(false));
  }, []);

  const refreshAlerts = () => {
    if (!admin || !canViewModule(admin, 'dashboard')) return;
    adminFetch(`/api/admin/dashboard?range=30d&channel=ALL&_t=${Date.now()}`)
      .then((d) => {
        setAlertCounts(d.alerts || {});
        setToast('Notifications refreshed.');
      })
      .catch(() => {});
  };

  const handleGlobalSearch = (val) => {
    setSearchQuery(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!val.trim()) {
      setSearchResults(null);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await adminFetch(`/api/admin/search?q=${encodeURIComponent(val.trim())}`);
        setSearchResults(res);
      } catch {
        setSearchResults(null);
      }
    }, 180);
  };

  const handleLogout = async () => {
    await signOutSupabaseWithSync();
    await adminFetch('/api/admin/auth/logout', { method: 'POST' }).catch(() => {});
    if (!isSupabaseConfigured()) {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    }
    setAdmin(null);
    if (onGlobalLogout) {
      onGlobalLogout();
    } else {
      navigate('/admin/login');
    }
  };

  if (checking) {
    return (
      <div className="admin-login-shell">
        <div style={{ fontSize: 14, opacity: 0.85 }}>Verifying administrator session...</div>
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminLoginScreen
        initialMode={route === '/admin/staff-login' ? 'staff' : 'admin'}
        onLoggedIn={(u, loginMode) => {
          try {
            sessionStorage.setItem('blendsy_tab_verified', '1');
          } catch {
            // ignore
          }
          setAdmin(u);
          triggerSheetsSync('admin_signin');
          const dest = u.isStaff || loginMode === 'staff' ? '/admin/staff-dashboard' : '/admin/dashboard';
          navigate(dest);
          if (canViewModule(u, 'dashboard')) {
            adminFetch('/api/admin/dashboard?range=30d&channel=ALL')
              .then((d) => setAlertCounts(d.alerts || {}))
              .catch(() => { });
          }
        }}
      />
    );
  }

  const visibleNavGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => {
      if (item.showForStaff) return Boolean(admin.isStaff);
      return canViewModule(admin, item.moduleKey);
    }),
  })).filter((g) => g.items.length > 0);

  const allItems = NAV_GROUPS.flatMap((g) => g.items);
  const activeItem = allItems.find((i) => i.path === route) || visibleNavGroups[0]?.items[0] || allItems[0];
  const isRouteAllowed = canAccessRoute(admin, route);
  const canCreateProduct = admin.isSuperAdmin || Boolean(admin.permissions?.products?.create);
  const canSeeDashboardAlerts = canViewModule(admin, 'dashboard');
  const totalUnreadAlerts =
    Number(alertCounts.lowStockIngredients || 0) +
    Number(alertCounts.lowStockProducts || 0) +
    Number(alertCounts.pendingBlends || 0) +
    Number(alertCounts.pendingB2bKyc || 0) +
    Number(alertCounts.pendingRfqs || 0) +
    Number(alertCounts.pendingCreators || 0) +
    Number(alertCounts.pendingLab || 0) +
    Number(alertCounts.pendingPayouts || 0) +
    Number(alertCounts.openTickets || 0);

  const hasSearchHits =
    searchResults &&
    (searchResults.products?.length ||
      searchResults.orders?.length ||
      searchResults.customers?.length ||
      searchResults.businesses?.length);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'open' : ''}`}>
        <div className="admin-side-top">
          <div className="admin-side-brand">
            <img src={blendsyHeaderMark} alt="Blendsy" className="admin-side-logo" />
            {!collapsed && (
              <div>
                <b>BLENDSY</b>
                {!admin.isStaff && <small>ADMIN PORTAL</small>}
              </div>
            )}
          </div>
          <button
            type="button"
            className="admin-btn sm"
            style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', border: 0 }}
            onClick={() => (mobileOpen ? setMobileOpen(false) : setCollapsed((c) => !c))}
            aria-label="Toggle sidebar"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {mobileOpen ? <X size={15} /> : collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <nav className="admin-nav" aria-label="Admin navigation">
          {visibleNavGroups.map((g) => (
            <div key={g.section}>
              {!collapsed && <div className="admin-nav-sec">{g.section}</div>}
              {g.items.map(({ path, label, Icon, badgeKey }) => {
                const count = badgeKey && canSeeDashboardAlerts ? Number(alertCounts[badgeKey] || 0) : 0;
                return (
                  <button
                    key={path}
                    type="button"
                    className={`admin-nav-btn ${route === path ? 'active' : ''}`}
                    onClick={() => navigate(path)}
                    title={collapsed ? `${label}${count > 0 ? ` (${count})` : ''}` : label}
                  >
                    <Icon size={16} style={{ flex: 'none' }} />
                    {!collapsed && <span className="admin-nav-lbl">{label}</span>}
                    {!collapsed && count > 0 && <em className="admin-nav-badge">{count}</em>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="admin-side-foot">
          <button type="button" className="admin-nav-btn" onClick={handleLogout} title="Sign out">
            <LogOut size={16} />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {mobileOpen && <div className="admin-scrim" onClick={() => setMobileOpen(false)} />}

      <div className="admin-main" ref={mainRef}>
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button type="button" className="admin-mobile-toggle" onClick={() => setMobileOpen(true)} aria-label="Open admin menu">
              <Menu size={18} />
            </button>
            <button
              type="button"
              className="admin-topbar-logo"
              onClick={() => navigate(admin?.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard')}
              aria-label="Blendsy Admin Dashboard"
              title="Blendsy Admin Dashboard"
            >
              <img src={blendsyHeaderMark} alt="Blendsy" />
            </button>
            <div className="admin-crumb-wrap">
              <div className="admin-topbar-title">{activeItem.label}</div>
            </div>
          </div>

          <div className="admin-global-search-wrap">
            <div className="admin-global-search">
              <Search size={14} />
              <input
                value={searchQuery}
                onChange={(e) => handleGlobalSearch(e.target.value)}
                placeholder="Search orders, products, customers, B2B..."
                aria-label="Global admin search"
              />
              {searchQuery && (
                <button type="button" className="admin-search-clear" onClick={() => { setSearchQuery(''); setSearchResults(null); }} aria-label="Clear search">
                  <X size={13} />
                </button>
              )}
            </div>
            {searchResults && (
              <div className="admin-search-popover">
                {!hasSearchHits ? (
                  <div className="adm-search-empty">No matching records for &ldquo;{searchQuery}&rdquo;</div>
                ) : (
                  <>
                    {searchResults.products?.length > 0 && (
                      <div className="adm-search-group">
                        <span>Products</span>
                        {searchResults.products.map((p) => (
                          <button key={p.id} type="button" onClick={() => navigate('/admin/products')}>
                            <b>{p.name}</b> <em>{inr(p.price)} · {p.stock_qty} in stock</em>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.orders?.length > 0 && (
                      <div className="adm-search-group">
                        <span>Orders</span>
                        {searchResults.orders.map((o) => (
                          <button key={o.id} type="button" onClick={() => navigate('/admin/orders', { orderId: o.id })}>
                            <b>{o.id}</b> <em>{o.customer_name} · {inr(o.total)}</em>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.businesses?.length > 0 && (
                      <div className="adm-search-group">
                        <span>B2B Businesses</span>
                        {searchResults.businesses.map((b) => (
                          <button key={b.id} type="button" onClick={() => navigate('/admin/b2b')}>
                            <b>{b.company_name}</b> <em>KYC: {b.kyc_status}</em>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.customers?.length > 0 && (
                      <div className="adm-search-group">
                        <span>Customers</span>
                        {searchResults.customers.map((c) => (
                          <button key={c.id} type="button" onClick={() => navigate('/admin/customers')}>
                            <b>{c.name}</b> <em>{c.email}</em>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="admin-topbar-right">
            <span className="admin-date-pill adm-hide-sm" title="Current date">
              <Calendar size={13} />
              {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            {canCreateProduct && (
              <button type="button" className="admin-btn sm primary adm-hide-xs" onClick={() => navigate('/admin/products')}>
                <Plus size={14} /> Add Product
              </button>
            )}

            {canSeeDashboardAlerts && (
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="adm-icon-circle"
                  onClick={() => { setShowNotifs((s) => !s); setShowProfileMenu(false); }}
                  aria-label="Pending notifications"
                >
                  <Bell size={16} />
                  {totalUnreadAlerts > 0 && <span className="adm-bell-badge">{totalUnreadAlerts}</span>}
                </button>
                {showNotifs && (
                  <div className="adm-dropdown-panel adm-notif-panel" role="dialog" aria-label="Admin notifications">
                    <div className="adm-dd-head">
                      <span>Notifications ({totalUnreadAlerts})</span>
                      <button type="button" className="adm-dd-refresh" onClick={refreshAlerts}>Refresh</button>
                    </div>
                    {(() => {
                      const nowLabel = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
                      const items = [
                        alertCounts.lowStockIngredients > 0 && {
                          id: 'low-stock',
                          title: 'Low-Stock Spice Ingredients',
                          desc: `${alertCounts.lowStockIngredients} ingredient(s) below minimum reorder threshold.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/inventory',
                        },
                        alertCounts.lowStockProducts > 0 && {
                          id: 'low-prod',
                          title: 'Products Running Low',
                          desc: `${alertCounts.lowStockProducts} catalogue SKU(s) need stock replenishment.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/products',
                        },
                        alertCounts.pendingBlends > 0 && {
                          id: 'blends',
                          title: 'Custom Blends Awaiting Review',
                          desc: `${alertCounts.pendingBlends} customer Blend Lab submission(s) ready for production.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/blends',
                        },
                        alertCounts.pendingB2bKyc > 0 && {
                          id: 'b2b-kyc',
                          title: 'Pending B2B Account Approvals',
                          desc: `${alertCounts.pendingB2bKyc} wholesale partner KYC application(s) awaiting review.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/b2b',
                        },
                        alertCounts.pendingCreators > 0 && {
                          id: 'creators',
                          title: 'Creator Studio Applications',
                          desc: `${alertCounts.pendingCreators} creator profile(s) or blend submission(s) pending.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/creators',
                        },
                        alertCounts.batchesMissingCoa > 0 && {
                          id: 'coa',
                          title: 'Quality & COA Pending',
                          desc: `${alertCounts.batchesMissingCoa} spice batch(es) awaiting lab COA verification.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/quality',
                        },
                        alertCounts.pendingRefunds > 0 && {
                          id: 'refunds',
                          title: 'Refund Requests Pending',
                          desc: `${alertCounts.pendingRefunds} customer refund request(s) require attention.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/payments',
                        },
                        alertCounts.openTickets > 0 && {
                          id: 'tickets',
                          title: 'Open Support Tickets',
                          desc: `${alertCounts.openTickets} customer or B2B support ticket(s) open.`,
                          time: `Updated ${nowLabel}`,
                          path: '/admin/support',
                        },
                      ].filter(Boolean);

                      if (items.length === 0) {
                        return (
                          <div className="adm-dd-empty">
                            <strong>All caught up</strong>
                            <span>No pending operational alerts right now.</span>
                          </div>
                        );
                      }
                      return items.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="adm-notif-item"
                          onClick={() => {
                            setShowNotifs(false);
                            navigate(n.path);
                          }}
                        >
                          <div className="adm-notif-title">{n.title}</div>
                          <div className="adm-notif-desc">{n.desc}</div>
                          <div className="adm-notif-time">{n.time}</div>
                        </button>
                      ));
                    })()}
                  </div>
                )}
              </div>
            )}

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="admin-user-chip"
                onClick={() => { setShowProfileMenu((s) => !s); setShowNotifs(false); }}
                style={{ cursor: 'pointer' }}
              >
                <i>{(admin.name || 'A')[0].toUpperCase()}</i>
                <span className="adm-hide-sm">{admin.name}</span>
                <ChevronDown size={13} className="adm-hide-sm" />
              </button>
              {showProfileMenu && (
                <div className="adm-dropdown-panel">
                  <div className="adm-dd-head">{admin.email} ({admin.roleName || admin.role})</div>
                  {admin.isStaff && (
                    <button type="button" onClick={() => navigate('/admin/staff-dashboard')}>My Workspace</button>
                  )}
                  {canViewModule(admin, 'settings') && (
                    <button type="button" onClick={() => navigate('/admin/settings')}>Admin &amp; Security</button>
                  )}
                  <button type="button" onClick={handleLogout} style={{ color: '#B64B35' }}>Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="admin-content">
          {!isRouteAllowed ? (
            <div className="admin-card" data-testid="access-restricted" style={{ padding: 36, maxWidth: 560, margin: '40px auto', textAlign: 'center' }}>
              <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#fdeae6', color: '#a62b1c', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
                <Lock size={24} />
              </div>
              <span className="admin-eyebrow" style={{ color: '#a62b1c' }}>403 · ACCESS RESTRICTED</span>
              <h2 style={{ margin: '6px 0 8px', color: '#2b1d14' }}>Permission Required</h2>
              <p style={{ color: 'var(--admin-muted)', fontSize: 13.5, marginBottom: 20 }}>
                Your account ({admin.roleName || admin.role}) is not authorized to access <code>{route}</code>. All permissions are enforced on both the interface and backend API.
              </p>
              <button
                type="button"
                className="admin-btn primary"
                onClick={() => navigate(admin.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard')}
              >
                Return to Authorized Workspace
              </button>
            </div>
          ) : (
            <Suspense fallback={<div className="admin-panel" style={{ padding: 28, textAlign: 'center' }}>Loading module...</div>}>
              {route === '/admin/staff-dashboard' && (
                <StaffDashboardView navigate={navigate} toast={setToast} />
              )}
              {(route === '/admin' || route === '/admin/dashboard') && (
                <AdminDashboardView navigate={navigate} setToast={setToast} onAlertCounts={setAlertCounts} />
              )}
              {route === '/admin/daily-sales' && <AdminDailySalesView setToast={setToast} />}
              {route === '/admin/revenue' && <AdminRevenueAnalyticsView setToast={setToast} />}
              {route === '/admin/product-performance' && (
                <AdminProductPerformanceView
                  setToast={setToast}
                  onPromoteProduct={(prod) => {
                    setPromoteProduct(prod);
                    navigate('/admin/content');
                  }}
                />
              )}
              {route === '/admin/customer-analytics' && <AdminCustomerIntelligenceView setToast={setToast} />}
              {route === '/admin/analytics' && (
                <AdminAnalyticsWorkspace
                  navigate={navigate}
                  setToast={setToast}
                  onPromoteProduct={(prod) => {
                    setPromoteProduct(prod);
                    navigate('/admin/content');
                  }}
                />
              )}
              {route === '/admin/reports' && <AdminReportsWorkspace setToast={setToast} />}
              {route === '/admin/content' && (
                <AdminContentStudio
                  setToast={setToast}
                  promoteProduct={promoteProduct}
                  onConsumePromote={() => setPromoteProduct(null)}
                />
              )}
              {route === '/admin/products' && <AdminProducts setToast={setToast} />}
              {route === '/admin/add-product' && <AdminAddProduct setToast={setToast} navigate={navigate} />}
              {route === '/admin/subscriptions' && <AdminSubscriptions setToast={setToast} />}
              {route === '/admin/editorial' && <AdminEditorialCms setToast={setToast} />}
              {route === '/admin/orders' && (
                <AdminOrders
                  setToast={setToast}
                  focusOrderId={focusOrderId}
                  onConsumeFocusOrder={() => setFocusOrderId(null)}
                />
              )}
              {route === '/admin/shipping' && <AdminOrders shippingFocus setToast={setToast} />}
              {route === '/admin/inventory' && <AdminInventory setToast={setToast} mode="inventory" />}
              {route === '/admin/ingredients' && <AdminInventory setToast={setToast} mode="ingredients" />}
              {route === '/admin/customers' && <AdminCustomers setToast={setToast} />}
              {route === '/admin/b2b' && <AdminB2B setToast={setToast} mode="businesses" />}
              {route === '/admin/rfqs' && <AdminB2B setToast={setToast} mode="rfqs" />}
              {route === '/admin/creators' && <AdminCreatorHub setToast={setToast} />}
              {route === '/admin/blends' && <AdminBlends setToast={setToast} />}
              {route === '/admin/payments' && <AdminPayments setToast={setToast} />}
              {route === '/admin/quality' && <AdminQuality setToast={setToast} />}
              {route === '/admin/support' && <AdminSupport setToast={setToast} />}
              {route === '/admin/offers' && <AdminOffers setToast={setToast} />}
              {route === '/admin/staff' && (
                <AdminStaffManagement
                  toast={setToast}
                  currentAdmin={admin}
                  onRefreshAdmin={async () => {
                    if (isSupabaseConfigured() && supabase) {
                      const { data: sessData } = await supabase.auth.getSession();
                      if (sessData?.session) {
                        const hydrated = await hydrateSupabaseSession(sessData.session);
                        if (hydrated.authenticated && (hydrated.admin || hydrated.user)) {
                          setAdmin(hydrated.admin || hydrated.user);
                        }
                      }
                    }
                  }}
                />
              )}
              {(route === '/admin/settings' || route === '/admin/logs') && (
                <AdminSettings admin={admin} setToast={setToast} viewMode={route === '/admin/logs' ? 'logs' : 'settings'} />
              )}
            </Suspense>
          )}
          <footer className="admin-footer">
            <div className="admin-footer-inner">
              <span>Blendsy Admin Portal — Spice Operations &amp; Analytics</span>
              <span>© 2026 Blendsy</span>
            </div>
          </footer>
        </main>
      </div>

      {toast && <div className="admin-toast" role="status">{toast}</div>}
    </div>
  );
}
