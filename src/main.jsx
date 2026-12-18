import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import blendsyHeaderMark from './assets/blendsy-header-mark.png?inline';
import { triggerSheetsSync } from './services/sheetsSyncService';
import { launchLiveRazorpayCheckout } from './services/razorpayService';
import {
  createSupabaseOrder,
  fetchSupabaseCustomerOrders,
  hydrateSupabaseSession,
  invokeEdgeFunction,
  isSupabaseConfigured,
  signOutSupabaseWithSync,
  supabase,
} from './services/supabaseClient';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  Boxes,
  Building2,
  ChartNoAxesCombined,
  Check,
  ChefHat,
  ChevronDown,
  CircleHelp,
  Clapperboard,
  ClipboardList,
  Compass,
  Factory,
  FileText,
  FlaskConical,
  Globe2,
  Headphones,
  Heart,
  Home,
  LayoutDashboard,
  Leaf,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  Network,
  Package,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Tags,
  Truck,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import './styles/tokens.css';
import './style.css';
import './styles/motion.css';
import {
  demoCreators,
  initialCreatorBlends,
  products,
  purchasableProducts,
  recipes,
  samplePantryItems,
} from './data/catalog';
import { HomeShowcase } from './components/HomeShowcase';
import { AnimatedIcon, Field, Logo, MobileTopTabs, PageIntro } from './components/SharedUI';
import {
  ExplorePage,
  MyBlendsPage,
  ProductDetailsPage,
  ProfilePage,
  RecipeDetailPage,
  RecipesPage,
  ReelsPage,
} from './components/D2CPages';
import {
  B2BOrdersPage,
  BulkOrdersPage,
  BusinessOverviewPage,
  BusinessProfilePage,
  FormulationsPage,
  InventoryPage,
  PrivateLabelPage,
  RequestQuotePage,
  SamplesPage,
  WholesaleCataloguePage,
} from './components/B2BPages';
import {
  BusinessPartnerNetworkPage,
  BusinessSupportCentrePage,
  CustomManufacturingPage,
  DistributorExportPage,
  QualityTraceabilityPage,
} from './components/B2BNewPages';
import { AuthScreen, ExperienceSwitcherModal } from './components/AuthAndOnboarding';
import { MyCardPage } from './components/MyCardPage';
import { MyPantryPage } from './components/MyPantryPage';
import {
  CartAndCheckout,
  OrdersPage,
  TRACKING_STAGES,
} from './components/CartCheckoutAndOrders';
import {
  BlendCreatorsPage,
  CreatorDashboardPage,
  CreatorProfilePage,
  CreatorRegisterPage,
} from './components/CreatorPages';
import { CREATOR_NAV_SECTIONS, CreatorStudioWorkspace } from './components/CreatorStudioWorkspace';
import { WishlistPage } from './components/WishlistPage';
import { CareersPage, CompanyInfoPage } from './components/CareersAndInfoPages';
const FreshGalleryPage = lazy(() =>
  import('./components/FreshGalleryPage').then((m) => ({ default: m.FreshGalleryPage }))
);
import { NotificationsPage } from './components/NotificationsPage';
const BlendLabFlow = lazy(() =>
  import('./components/BlendLabFlow').then((m) => ({ default: m.BlendLabFlow }))
);
const AdminApp = lazy(() =>
  import('./admin/AdminApp').then((m) => ({ default: m.AdminApp }))
);

const safeParse = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

function App({ initialSession = null, onGlobalLogout, blockedNotice = '' } = {}) {
  const [user, setUser] = useState(() => initialSession?.user || safeParse('blendsy-current-user', null));
  const [authMode, setAuthMode] = useState(false);
  const [showExpModal, setShowExpModal] = useState(false);

  const initialIsCreatorUrl = window.location.pathname.startsWith('/creator');
  const initialIsFreshGalleryUrl = window.location.pathname === '/fresh-gallery' || window.location.pathname.startsWith('/fresh-gallery/');
  const initialIsNotificationsUrl = window.location.pathname === '/notifications' || window.location.pathname.startsWith('/notifications/');
  const initialIsBlendLabUrl = window.location.pathname === '/blend-lab' || window.location.pathname.startsWith('/blend-lab/');
  const initialIsVerifiedCreator = Boolean(initialSession?.user?.isVerifiedCreator);
  const [mode, setMode] = useState(() => {
    if (initialIsFreshGalleryUrl || initialIsNotificationsUrl || initialIsBlendLabUrl) return 'D2C';
    if (initialSession?.accountType === 'creator' || (initialIsCreatorUrl && initialIsVerifiedCreator)) return 'CREATOR';
    if (initialSession?.accountType === 'b2b') return 'B2B';
    if (initialSession?.accountType === 'customer') return 'D2C';
    if (initialIsCreatorUrl) return 'D2C';
    return localStorage.getItem('blendsy-mode') || 'D2C';
  });
  const defaultD2cPage = () => 'Home';
  const [page, setPage] = useState(() => {
    if (initialIsNotificationsUrl) return 'All Notifications';
    if (initialIsFreshGalleryUrl) return 'Fresh Gallery';
    if (initialIsBlendLabUrl) return 'Blend Lab';
    if (initialSession?.accountType === 'creator' || (initialIsCreatorUrl && initialIsVerifiedCreator)) return 'Creator Dashboard';
    if (initialSession?.accountType === 'b2b') return 'Wholesale catalogue';
    if (initialSession?.accountType === 'customer') return defaultD2cPage();
    if (initialIsCreatorUrl) return 'Creator Dashboard';
    return mode === 'B2B' ? 'Wholesale catalogue' : mode === 'CREATOR' ? 'Creator Dashboard' : defaultD2cPage();
  });
  const [navStack, setNavStack] = useState([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 767
  );
  const hamburgerBtnRef = useRef(null);
  const drawerCloseBtnRef = useRef(null);
  const wasMobileOpenRef = useRef(false);
  const blendIframeRef = useRef(null);
  const [blendLabSession, setBlendLabSession] = useState({ mode: 'new', blend: null, nonce: 0 });
  const [openB2bGroups, setOpenB2bGroups] = useState({
    BUSINESS: true,
    'PRODUCTS & CUSTOMIZATION': true,
    PROCUREMENT: true,
    'BUSINESS GROWTH': true,
  });
  const [cart, setCart] = useState(() => safeParse('blendsy-cart', []));
  const [wishlist, setWishlist] = useState(() => safeParse('blendsy-saved', []));
  const [customBlends, setCustomBlends] = useState(() =>
    safeParse('blendsy-custom-blends', [])
  );
  const [pantry, setPantry] = useState(() =>
    safeParse('blendsy-pantry', samplePantryItems)
  );
  const [paymentMethods, setPaymentMethods] = useState(() =>
    safeParse('blendsy-payment-methods', [])
  );

  const [creators, setCreators] = useState(() =>
    safeParse('blendsy-creators', demoCreators)
  );
  const [creatorBlends, setCreatorBlends] = useState(() =>
    safeParse('blendsy-creator-blends', initialCreatorBlends)
  );
  const [registeredCreator, setRegisteredCreator] = useState(() => {
    if (initialSession?.user?.isVerifiedCreator && initialSession?.user?.creatorProfile) {
      return initialSession.user.creatorProfile;
    }
    if (initialSession?.user && !initialSession.user.isVerifiedCreator) {
      return null;
    }
    const cached = safeParse('blendsy-my-creator-profile', null);
    const activeEmail = String(initialSession?.user?.email || '').trim().toLowerCase();
    const cachedEmail = String(cached?.email || '').trim().toLowerCase();
    if (cached && activeEmail && cachedEmail && cachedEmail === activeEmail) {
      return cached;
    }
    return null;
  });
  const [selectedCreatorId, setSelectedCreatorId] = useState(demoCreators[0].id);
  const [creatorFollows, setCreatorFollows] = useState(() =>
    safeParse('blendsy-creator-follows', [])
  );

  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifWrapRef = useRef(null);

  useEffect(() => {
    if (!notifOpen) return undefined;
    const onOutside = (e) => {
      if (notifWrapRef.current && !notifWrapRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [notifOpen]);

  const loadNotifications = () => {
    setNotificationsLoading((prev) => (notifications.length === 0 ? true : prev));
    if (isSupabaseConfigured() && supabase && user?.id) {
      Promise.resolve(
        supabase
          .from('user_notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50)
      )
        .then(({ data }) => {
          if (Array.isArray(data)) setNotifications(data);
        })
        .catch(() => {})
        .finally(() => setNotificationsLoading(false));
      return;
    }
    if (isSupabaseConfigured()) {
      setNotificationsLoading(false);
      return;
    }
    fetch('/api/notifications', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
      })
      .catch(() => { })
      .finally(() => setNotificationsLoading(false));
  };

  useEffect(() => {
    if (!user?.id) return undefined;
    loadNotifications();

    const onFocus = () => loadNotifications();
    window.addEventListener('focus', onFocus);

    let channel = null;
    if (isSupabaseConfigured() && supabase) {
      channel = supabase
        .channel(`user-notifs-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'user_notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            if (payload?.new) {
              setNotifications((prev) => {
                if (prev.some((n) => n.id === payload.new.id)) return prev;
                return [payload.new, ...prev];
              });
            }
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('focus', onFocus);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [user?.id]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const markNotificationRead = async (id) => {
    setNotifications((old) => old.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    try {
      if (isSupabaseConfigured() && supabase && user?.id) {
        await supabase.from('user_notifications').update({ is_read: true }).eq('id', id).eq('user_id', user.id);
        return;
      }
      await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        credentials: 'same-origin',
      });
    } catch {
      // keep optimistic update
    }
  };

  const markAllNotificationsRead = async () => {
    setNotifications((old) => old.map((n) => ({ ...n, is_read: true })));
    try {
      if (isSupabaseConfigured() && supabase && user?.id) {
        await supabase.from('user_notifications').update({ is_read: true }).eq('user_id', user.id);
        return;
      }
      await fetch('/api/notifications/mark-all-read', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // keep optimistic update
    }
  };

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [toast, setToast] = useState('');
  const [blendName, setBlendName] = useState('My Signature Masala');
  const [business, setBusiness] = useState(() =>
    safeParse('blendsy-business', { name: 'Your business', type: 'Restaurant' })
  );
  const [profile, setProfile] = useState(() => {
    const stored = safeParse('blendsy-profile', null);
    const sameEmail =
      stored &&
      user?.email &&
      String(stored.email || '').toLowerCase() === String(user.email).toLowerCase();
    return {
      name: user?.name || (sameEmail ? stored.name : '') || '',
      email: user?.email || (sameEmail ? stored.email : '') || '',
      phone: user?.phone || (sameEmail ? stored.phone : '') || '',
      phoneVerified: Boolean(user?.phoneVerified || user?.phone_verified || (sameEmail && (stored.phoneVerified || stored.phone_verified))),
      address: user?.address || (sameEmail ? stored.address : '') || '',
      city: user?.city || (sameEmail ? stored.city : '') || '',
      pin: user?.pin || (sameEmail ? stored.pin : '') || '',
      heat: user?.heatPreference || (sameEmail ? stored.heat : '') || 'Medium',
    };
  });
  const [orders, setOrders] = useState(() => safeParse('blendsy-orders', []));
  const [rfqs, setRfqs] = useState(() => safeParse('blendsy-rfqs', []));
  const [samples, setSamples] = useState(() => safeParse('blendsy-samples', []));
  const [inventory, setInventory] = useState(() =>
    safeParse(
      'blendsy-inventory',
      purchasableProducts.slice(0, 6).map((p) => ({
        id: p.id,
        name: p.name,
        available: '',
        reserved: '',
        reorderAt: 5,
      }))
    )
  );
  const [form, setForm] = useState({});
  const [supportForm, setSupportForm] = useState({ email: '', topic: '', message: '' });
  const [liveProducts, setLiveProducts] = useState(purchasableProducts);
  const [liveBanners, setLiveBanners] = useState([]);
  const [liveCollections, setLiveCollections] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedRecipe, setSelectedRecipe] = useState(recipes[0]);

  const trackEvent = (eventType, entityType, entityId, extra = {}) => {
    if (isSupabaseConfigured()) return;
    fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType,
        portal: mode === 'B2B' ? 'B2B' : 'D2C',
        entityType,
        entityId: String(entityId),
        ...extra,
      }),
    }).catch(() => { });
  };

  const mapSupabaseOrder = (srv) => {
    const statusText = String(srv.fulfilment_status || 'Order Placed');
    const inferredStep =
      Number(srv.tracking_step || 0) > 0
        ? Number(srv.tracking_step)
        : /deliver/i.test(statusText)
          ? 6
          : /out for/i.test(statusText)
            ? 5
            : /ship/i.test(statusText)
              ? 4
              : /pack/i.test(statusText)
                ? 3
                : /process/i.test(statusText)
                  ? 2
                  : /cancel/i.test(statusText)
                    ? 0
                    : /paid/i.test(String(srv.payment_status || ''))
                      ? 1
                      : 0;

    const statusToStep = {
      'Order Placed': 0,
      Pending: 0,
      'Payment Confirmed': 1,
      Paid: 1,
      'Order Processing': 2,
      Packed: 3,
      Shipped: 4,
      'Out for Delivery': 5,
      Delivered: 6,
    };
    const timestamps = {};
    if (srv.created_at) {
      timestamps[0] = new Date(srv.created_at).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (Array.isArray(srv.order_status_history)) {
      for (const h of srv.order_status_history) {
        const stIdx = statusToStep[String(h.status || '')];
        if (stIdx !== undefined && h.created_at) {
          timestamps[stIdx] = new Date(h.created_at).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      }
    }

    return {
      id: srv.id,
      user_id: srv.user_id,
      userId: srv.user_id,
      invoice_storage_path: srv.invoice_storage_path || '',
      date: srv.created_at ? new Date(srv.created_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
      expectedDelivery: srv.estimated_delivery || '3–5 business days',
      items: (srv.order_items || srv.items || []).map((it) => {
        const matchedProd = liveProducts.find(
          (p) => (it.product_id && Number(p.id) === Number(it.product_id)) || p.name === it.name
        );
        return {
          id: it.product_id || it.id,
          name: it.name,
          unit: it.unit || '100 g',
          qty: Number(it.qty || 1),
          price: Number(it.unit_price ?? it.price ?? 0),
          image: it.image || matchedProd?.image || '',
          color: matchedProd?.color || '#6E432C',
          palette: matchedProd?.palette || 'cacao',
        };
      }),
      subtotal: Number(srv.subtotal || 0),
      gstTax: Number(srv.gst_tax ?? srv.gstTax ?? 0),
      couponCode: srv.coupon_code || '',
      total: Number(srv.total || 0),
      discount: Number(srv.discount || 0),
      deliveryFee: Number(srv.delivery_fee || 0),
      delivery: srv.delivery_address || srv.delivery || {},
      paymentMethod: srv.payment_method || 'Razorpay',
      paymentStatus: srv.payment_status || 'Pending',
      paymentState:
        statusText === 'Cancelled' || /cancel|fail|refund/i.test(String(srv.payment_status || ''))
          ? 'Cancelled'
          : /pending|to pay|unpaid|cod_pending/i.test(String(srv.payment_status || 'Pending'))
            ? 'To Pay'
            : 'Confirmed',
      cancelled: statusText === 'Cancelled' || /cancel/i.test(String(srv.payment_status || '')),
      returnStatus: srv.return_reason ? 'Return Requested' : '',
      trackingStep: inferredStep,
      timestamps,
      deliveryStatus: statusText,
      status: statusText,
      courier: srv.courier || '',
      awbNumber: srv.awb_number || '',
    };
  };

  // Sync live catalog from Supabase (when configured) or local SQLite fallback
  useEffect(() => {
    let active = true;

    if (isSupabaseConfigured() && supabase) {
      Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('published', true)
          .eq('archived', false)
          .eq('purchasable', true)
          .order('id', { ascending: true }),
        supabase.from('inventory').select('product_id, stock_qty, reserved_qty, min_stock_level'),
      ])
        .then(([{ data: sbProducts }, { data: sbInventory }]) => {
          if (!active || !Array.isArray(sbProducts) || sbProducts.length === 0) return;
          const invMap = new Map();
          for (const inv of sbInventory || []) {
            if (!invMap.has(inv.product_id)) invMap.set(inv.product_id, inv);
          }
          const mapped = sbProducts.map((p) => {
            const inv = invMap.get(p.id);
            const avail = inv ? Math.max(0, Number(inv.stock_qty || 0) - Number(inv.reserved_qty || 0)) : 60;
            return {
              id: p.id,
              product_id: p.id,
              sku: p.sku,
              name: p.name,
              kind: p.kind,
              collections: Array.isArray(p.collections) ? p.collections : [],
              unit: p.unit || '100 g',
              packSizes: Array.isArray(p.pack_sizes) ? p.pack_sizes : ['100 g', '250 g', '500 g'],
              heat: p.heat || 'Medium',
              note: p.note || '',
              description: p.description || '',
              origin: p.origin || '',
              image: p.primary_image_url || '/products/garam masala.png',
              primary_image_url: p.primary_image_url || '',
              gallery_urls: Array.isArray(p.gallery_urls) ? p.gallery_urls : [],
              color: p.color || '#6E432C',
              palette: p.palette || 'cacao',
              price: Number(p.base_price || 0),
              mrp: p.mrp != null ? Number(p.mrp) : null,
              wholesalePrice: Number(p.wholesale_price || 480),
              moqKg: Number(p.moq_kg || 5),
              moq: `${Number(p.moq_kg || 5)} kg`,
              stockQty: avail,
              minStockLevel: Number(inv?.min_stock_level ?? 10),
              inStock: avail > 0,
              bestseller: Boolean(p.bestseller),
              featured: Boolean(p.featured),
              trending: Boolean(p.trending),
              purchasable: p.purchasable !== false,
              published: p.published !== false,
              sourceType: p.source_type || 'admin',
              creatorName: p.creator_name || '',
            };
          });
          setLiveProducts(mapped);
          // Sync creator blends with real Supabase product IDs so creator blend checkouts succeed
          const sbCreators = mapped.filter((p) => p.sourceType === 'creator');
          if (sbCreators.length > 0) {
            setCreatorBlends((prev) =>
              prev.map((cb) => {
                const match = sbCreators.find((sp) => sp.name.toLowerCase() === String(cb.name || '').toLowerCase());
                return match ? { ...cb, id: match.id, product_id: match.id, price: match.price, inStock: match.inStock } : cb;
              })
            );
          }
        })
        .catch(() => {});

      return () => { active = false; };
    }

    fetch('/api/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.products) && data.products.length > 0) {
          setLiveProducts(data.products);
        }
        if (Array.isArray(data.banners)) {
          setLiveBanners(data.banners);
        }
        if (Array.isArray(data.collections)) {
          setLiveCollections(data.collections);
        }
        if (Array.isArray(data.creators) && data.creators.length > 0) {
          setCreators(data.creators);
        }
        if (Array.isArray(data.creatorBlends) && data.creatorBlends.length > 0) {
          setCreatorBlends((prev) => {
            const byId = new Map(prev.map((b) => [String(b.id), b]));
            for (const item of data.creatorBlends) {
              byId.set(String(item.id), item);
            }
            return Array.from(byId.values());
          });
        }
      })
      .catch(() => { });

    fetch('/api/orders')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.orders) || data.orders.length === 0) return;
        setOrders((localOrders) => {
          const byId = new Map(localOrders.map((o) => [o.id, o]));
          for (const srv of data.orders) {
            const existing = byId.get(srv.id) || {};
            byId.set(srv.id, {
              ...existing,
              id: srv.id,
              date: existing.date || new Date(srv.created_at).toLocaleDateString('en-IN'),
              expectedDelivery: srv.estimated_delivery || existing.expectedDelivery || '',
              items: existing.items || srv.items || [],
              total: Number(srv.total),
              discount: Number(srv.discount || 0),
              deliveryFee: Number(srv.delivery_fee || 0),
              delivery: srv.delivery || existing.delivery || {},
              paymentMethod: srv.payment_method || existing.paymentMethod || 'UPI',
              paymentStatus: srv.payment_status,
              trackingStep: Number(srv.tracking_step || 0),
              deliveryStatus: srv.fulfilment_status,
              status: srv.fulfilment_status,
              courier: srv.courier || '',
              awbNumber: srv.awb_number || '',
            });
          }
          return Array.from(byId.values());
        });
      })
      .catch(() => { });

    return () => { active = false; };
  }, []);

  const allProducts = useMemo(
    () => [...liveProducts, ...products.filter((p) => p.purchasable === false), ...creatorBlends],
    [liveProducts, creatorBlends]
  );

  useEffect(() => localStorage.setItem('blendsy-cart', JSON.stringify(cart)), [cart]);
  useEffect(() => localStorage.setItem('blendsy-saved', JSON.stringify(wishlist)), [wishlist]);
  useEffect(
    () => localStorage.setItem('blendsy-custom-blends', JSON.stringify(customBlends)),
    [customBlends]
  );
  useEffect(() => localStorage.setItem('blendsy-orders', JSON.stringify(orders)), [orders]);

  // Always hydrate & refresh customer orders from Supabase on sign-in and whenever opening My Orders
  const isViewingOrders = page === 'My Orders' || page === 'Orders & invoices';
  useEffect(() => {
    if (!isSupabaseConfigured() || !user?.id) return;
    let active = true;
    fetchSupabaseCustomerOrders()
      .then((sbOrders) => {
        if (!active || !Array.isArray(sbOrders)) return;
        const mapped = sbOrders.map(mapSupabaseOrder);
        setOrders((prev) => {
          const byId = new Map(mapped.map((m) => [m.id, m]));
          // Keep any local orders belonging to the same user that haven't synced yet
          for (const localOrd of prev) {
            const belongsToUser =
              localOrd.userId === user.id ||
              localOrd.user_id === user.id ||
              (user.email && String(localOrd.delivery?.email || '').toLowerCase() === String(user.email).toLowerCase());
            if (belongsToUser && !byId.has(localOrd.id)) {
              byId.set(localOrd.id, localOrd);
            }
          }
          return Array.from(byId.values());
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user?.id, isViewingOrders]);
  useEffect(() => localStorage.setItem('blendsy-rfqs', JSON.stringify(rfqs)), [rfqs]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const pushNotification = (text, opts = {}) => {
    const title = opts.title || 'Blendsy Update';
    const type = opts.type || 'general';
    const destination = opts.destination || '';
    const tempId = 'notif-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    const createdAt = new Date().toISOString();
    setNotifications((old) => [
      { id: tempId, title, description: text, type, destination, is_read: false, created_at: createdAt },
      ...old,
    ]);
    if (isSupabaseConfigured()) {
      if (supabase && user?.id) {
        Promise.resolve(
          supabase
            .from('user_notifications')
            .insert({
              user_id: user.id,
              title: String(title).slice(0, 160),
              description: String(text || '').slice(0, 500),
              type,
              destination,
              is_read: false,
            })
            .select('*')
            .single()
        )
          .then(({ data }) => {
            if (data?.id) {
              setNotifications((old) => {
                const withoutDup = old.filter((n) => n.id !== data.id);
                return withoutDup.map((n) => (n.id === tempId ? data : n));
              });
            }
          })
          .catch(() => {});
      }
      return;
    }
    fetch('/api/notifications', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description: text, type, destination }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.notification) {
          setNotifications((old) => old.map((n) => (n.id === tempId ? data.notification : n)));
        }
      })
      .catch(() => { });
  };

  const ROOT_D2C_TABS = ['Home', 'Explore', 'Blend Lab', 'Blendio', 'Blend Creators'];
  const ROOT_B2B_TABS = ['Business overview', 'Inventory', 'Samples', 'Bulk orders', 'Request a quote', 'Private label'];

  const go = (p) => {
    const isAlreadyCreator = Boolean(user?.isVerifiedCreator || registeredCreator);
    if (p === 'Creator registration' && isAlreadyCreator) {
      setMode('CREATOR');
      localStorage.setItem('blendsy-mode', 'CREATOR');
      if (!window.location.pathname.startsWith('/creator')) {
        window.history.pushState({}, '', '/creator');
      }
      setPage('Creator Dashboard');
      setMobileOpen(false);
      return;
    }
    if (p === 'All Notifications') {
      loadNotifications();
      setNotifOpen(false);
    }
    const isCreatorPage = p === 'Creator dashboard' || CREATOR_NAV_SECTIONS.includes(p);
    if (isCreatorPage && user?.isVerifiedCreator) {
      if (mode !== 'CREATOR') {
        setMode('CREATOR');
        localStorage.setItem('blendsy-mode', 'CREATOR');
      }
      if (!window.location.pathname.startsWith('/creator')) {
        window.history.pushState({}, '', '/creator');
      }
    } else if (!isCreatorPage && mode === 'CREATOR') {
      setMode('D2C');
      localStorage.setItem('blendsy-mode', 'D2C');
      if (window.location.pathname.startsWith('/creator')) {
        window.history.pushState({}, '', '/');
      }
    }

    setPage((prev) => {
      if (prev && prev !== p && prev !== 'Welcome') {
        setNavStack((s) => (ROOT_D2C_TABS.includes(p) || ROOT_B2B_TABS.includes(p) ? [] : [...s.slice(-9), prev]));
      }
      return p;
    });
    if (p === 'Blend Lab') {
      if (window.location.pathname !== '/blend-lab') {
        window.history.pushState({}, '', '/blend-lab');
      }
    } else if (p === 'Fresh Gallery') {
      if (window.location.pathname !== '/fresh-gallery') {
        window.history.pushState({}, '', '/fresh-gallery');
      }
    } else if (p === 'All Notifications') {
      if (window.location.pathname !== '/notifications') {
        window.history.pushState({}, '', '/notifications');
      }
      loadNotifications();
    } else if (
      !isCreatorPage &&
      (window.location.pathname.startsWith('/fresh-gallery') ||
        window.location.pathname.startsWith('/notifications') ||
        window.location.pathname.startsWith('/blend-lab') ||
        window.location.pathname.startsWith('/creator'))
    ) {
      window.history.pushState({}, '', '/');
    }
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    setNavStack((s) => {
      if (s.length > 0) {
        const prev = s[s.length - 1];
        setPage(prev);
        return s.slice(0, -1);
      }
      setPage(mode === 'B2B' ? 'Wholesale catalogue' : 'Home');
      return [];
    });
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const choose = (m) => {
    if (m === 'CREATOR' && !user?.isVerifiedCreator) {
      setMode('D2C');
      localStorage.setItem('blendsy-mode', 'D2C');
      go('Creator registration');
      return;
    }
    setMode(m);
    localStorage.setItem('blendsy-mode', m);
    setShowExpModal(false);
    if (m === 'CREATOR') {
      if (!window.location.pathname.startsWith('/creator')) {
        window.history.pushState({}, '', '/creator');
      }
      go('Creator Dashboard');
    } else {
      if (window.location.pathname.startsWith('/creator')) {
        window.history.pushState({}, '', '/');
      }
      go(m === 'B2B' ? 'Wholesale catalogue' : defaultD2cPage());
    }
  };

  const refreshAuthSession = () => {
    if (isSupabaseConfigured()) {
      hydrateSupabaseSession()
        .then((data) => {
          if (!data?.authenticated || !data?.user) return;
          (() => {
    const sc = safeParse('blendsy-my-creator-profile', null);
    const u = sc && sc.userId && sc.userId === data.user.id
      ? { ...data.user, isVerifiedCreator: true, creatorProfile: sc }
      : { ...data.user, isVerifiedCreator: Boolean(data.user.isVerifiedCreator) };
    setUser(u);
  })();
          localStorage.setItem('blendsy-current-user', JSON.stringify(data.user));
          if (data.user.isVerifiedCreator) {
            setMode('CREATOR');
            localStorage.setItem('blendsy-mode', 'CREATOR');
            window.history.pushState({}, '', '/creator');
            go('Creator Dashboard');
          }
        })
        .catch(() => {});
      return;
    }

    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.user) return;
        (() => {
    const sc = safeParse('blendsy-my-creator-profile', null);
    const u = sc && sc.userId && sc.userId === data.user.id
      ? { ...data.user, isVerifiedCreator: true, creatorProfile: sc }
      : { ...data.user, isVerifiedCreator: Boolean(data.user.isVerifiedCreator) };
    setUser(u);
  })();
        localStorage.setItem('blendsy-current-user', JSON.stringify(data.user));
        if (window.location.pathname.startsWith('/creator') && data.user.isVerifiedCreator) {
          setMode('CREATOR');
          setPage('Creator Dashboard');
        } else if (!data.user.isVerifiedCreator && localStorage.getItem('blendsy-mode') === 'CREATOR') {
          setMode('D2C');
          localStorage.setItem('blendsy-mode', 'D2C');
          setPage('Home');
        }
        if (data.user.isVerifiedCreator) {
          setMode('CREATOR');
          localStorage.setItem('blendsy-mode', 'CREATOR');
          window.history.pushState({}, '', '/creator');
          go('Creator Dashboard');
        }
      })
      .catch(() => { });
  };

  // Hydrate authenticated server-side user session & synced state on mount
  useEffect(() => {
    let active = true;
    if (isSupabaseConfigured()) {
      // Clear any stale local SQLite usr-... user left in localStorage
      const cached = safeParse('blendsy-current-user', null);
      if (cached?.id && String(cached.id).startsWith('usr-')) {
        localStorage.removeItem('blendsy-current-user');
    localStorage.removeItem('blendsy-my-creator-profile');
    localStorage.removeItem('blendsy-creator-draft');
      }
      hydrateSupabaseSession()
        .then((data) => {
          if (!active || !data?.authenticated || !data?.user) return;
          const dbCreator = data.user.creatorProfile || null;
          const isCreator = Boolean(data.user.isVerifiedCreator && dbCreator);
          const u = {
            ...data.user,
            isVerifiedCreator: isCreator,
            creatorProfile: isCreator ? dbCreator : null,
          };
          setUser(u);
          if (isCreator && dbCreator) {
            setRegisteredCreator(dbCreator);
            localStorage.setItem('blendsy-my-creator-profile', JSON.stringify(dbCreator));
          } else {
            setRegisteredCreator(null);
            localStorage.removeItem('blendsy-my-creator-profile');
            setMode((m) => (m === 'CREATOR' ? 'D2C' : m));
          }
          localStorage.setItem('blendsy-current-user', JSON.stringify(u));
          setProfile((old) => {
            const nextPhone = data.user.phone ?? old.phone;
            const nextVerified = Boolean(data.user.phoneVerified || data.user.phone_verified || old.phoneVerified);
            return {
              ...old,
              name: data.user.name || old.name,
              email: data.user.email || old.email,
              phone: nextPhone,
              phoneVerified: nextVerified,
              verifiedPhone: nextVerified ? (nextPhone || old.verifiedPhone || '') : (old.verifiedPhone || ''),
              address: data.user.address ?? old.address,
              city: data.user.city ?? old.city,
              pin: data.user.pin ?? old.pin,
              heat: data.user.heatPreference || old.heat || 'Medium',
            };
          });
        })
        .catch(() => {});
      return () => { active = false; };
    }

    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.user) return;
        (() => {
    const sc = safeParse('blendsy-my-creator-profile', null);
    const u = sc && sc.userId && sc.userId === data.user.id
      ? { ...data.user, isVerifiedCreator: true, creatorProfile: sc }
      : { ...data.user, isVerifiedCreator: Boolean(data.user.isVerifiedCreator) };
    setUser(u);
  })();
        localStorage.setItem('blendsy-current-user', JSON.stringify(data.user));
        if (window.location.pathname.startsWith('/creator') && data.user.isVerifiedCreator) {
          setMode('CREATOR');
          setPage('Creator Dashboard');
        } else if (!data.user.isVerifiedCreator && localStorage.getItem('blendsy-mode') === 'CREATOR') {
          setMode('D2C');
          localStorage.setItem('blendsy-mode', 'D2C');
          setPage('Home');
        }
        setProfile((old) => ({
          ...old,
          name: data.user.name,
          email: data.user.email,
          phone: data.user.phone ?? old.phone,
          address: data.user.address ?? old.address,
          city: data.user.city ?? old.city,
          pin: data.user.pin ?? old.pin,
          heat: data.user.heatPreference || old.heat || 'Medium',
        }));
        if (data.state) {
          if (Array.isArray(data.state.cart)) setCart(data.state.cart);
          if (Array.isArray(data.state.wishlist)) setWishlist(data.state.wishlist);
          if (Array.isArray(data.state.pantry) && data.state.pantry.length > 0) setPantry(data.state.pantry);
          if (Array.isArray(data.state.blends) && data.state.blends.length > 0) setCustomBlends(data.state.blends);
        }
      })
      .catch(() => { });
    return () => { active = false; };
  }, []);

  // Auto-sync cart, wishlist, pantry & custom blends to SQLite when local backend mode is active
  useEffect(() => {
    if (!user?.id || isSupabaseConfigured()) return;
    const t = setTimeout(() => {
      fetch('/api/customer/state', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cart, wishlist, pantry, blends: customBlends }),
      }).catch(() => { });
    }, 250);
    return () => clearTimeout(t);
  }, [user?.id, cart, wishlist, pantry, customBlends]);

  const handleAuthenticated = (u) => {
    const cleanUser = { ...u };
    const synced = cleanUser.syncedState;
    delete cleanUser.syncedState;
    setUser(cleanUser);
    localStorage.setItem('blendsy-current-user', JSON.stringify(cleanUser));
    setProfile({
      name: cleanUser.name || '',
      email: cleanUser.email || '',
      phone: cleanUser.phone || '',
      address: cleanUser.address || '',
      city: cleanUser.city || '',
      pin: cleanUser.pin || '',
      heat: cleanUser.heatPreference || 'Medium',
    });
    if (synced) {
      if (Array.isArray(synced.cart)) setCart(synced.cart);
      if (Array.isArray(synced.wishlist)) setWishlist(synced.wishlist);
      if (Array.isArray(synced.pantry) && synced.pantry.length > 0) setPantry(synced.pantry);
      if (Array.isArray(synced.blends) && synced.blends.length > 0) setCustomBlends(synced.blends);
    }
    setAuthMode(false);
    if (cleanUser.isVerifiedCreator) {
      setMode('CREATOR');
      localStorage.setItem('blendsy-mode', 'CREATOR');
      window.history.pushState({}, '', '/creator');
      go('Creator Dashboard');
      setToast(`Welcome to your Creator Workspace, ${cleanUser.name}!`);
      return;
    }
    if (cleanUser.role === 'b2b') {
      choose('B2B');
    } else if (!mode || mode === 'CREATOR') {
      choose('D2C');
    } else {
      go(mode === 'B2B' ? 'Wholesale catalogue' : 'Home');
    }
    setToast(`Welcome, ${cleanUser.name}!`);
  };

  useEffect(() => {
    if (blockedNotice) setToast(blockedNotice);
  }, [blockedNotice]);

  const clearAccountStorage = () => {
    [
      'blendsy-orders',
      'blendsy-current-user',
      'blendsy-my-creator-profile',
      'blendsy-creator-draft',
      'blendsy-rfqs',
      'blendsy-samples',
      'blendsy-private-label',
      'blendsy-inventory',
      'blendsy-inventory-history',
      'blendsy-business',
      'blendsy-b2b-docs',
      'blendsy-b2b-team',
      'blendsy-b2b-drafts',
      'blendsy-b2b-schedules',
      'blendsy-b2b-partners',
      'blendsy-b2b-mfg',
      'blendsy-b2b-export',
      'blendsy-b2b-tickets',
      'blendsy-formulation-statuses',
      'blendsy-custom-blends',
      'blendsy-saved',
      'blendsy-pantry',
      'blendsy-cart',
      'blendsy-profile',
      'blendsy-payment-methods',
      'blendsy-reel-likes',
      'blendsy-reel-saves',
      'blendsy-reel-follows',
      'blendsy-reel-comments',
    ].forEach((k) => localStorage.removeItem(k));
  };

  const handleLogout = async () => {
    await signOutSupabaseWithSync();
    if (!isSupabaseConfigured()) {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => { });
    }
    setUser(null);
    setOrders([]);
    setRfqs([]);
    setSamples([]);
    setInventory([]);
    setWishlist([]);
    setCart([]);
    setCustomBlends([]);
    setPaymentMethods([]);
    setPantry(samplePantryItems);
    setProfile({ name: '', email: '', phone: '', address: '', city: '', pin: '', heat: 'Medium' });
    clearAccountStorage();
    setRegisteredCreator(null);
    setMode('D2C');
    localStorage.setItem('blendsy-mode', 'D2C');
    if (onGlobalLogout) {
      onGlobalLogout();
      return;
    }
    go('Welcome');
    setToast('Signed out securely.');
  };

  const trackProductEvent = (eventType, product) => {
    if (!product || isSupabaseConfigured()) return;
    fetch('/api/analytics/track', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType,
        productId: Number(product.id) || null,
        creatorId: product.creatorId || '',
      }),
    }).catch(() => { });
  };

  const add = (p, qty = 1) => {
    if (p.inStock === false) {
      setToast(`${p.name} is currently out of stock.`);
      return;
    }
    setCart((old) => {
      const key = `${p.id}-${p.unit || ''}`;
      const f = old.find((x) => `${x.id}-${x.unit || ''}` === key);
      return f
        ? old.map((x) => (`${x.id}-${x.unit || ''}` === key ? { ...x, qty: x.qty + qty } : x))
        : [...old, { ...p, qty }];
    });
    trackProductEvent('add_to_cart', p);
    setToast(`${p.name} added to your cart`);
  };

  const updateQty = (id, d) =>
    setCart((old) =>
      old.map((x) => (x.id === id ? { ...x, qty: Math.max(1, x.qty + d) } : x))
    );
  const remove = (id) => setCart((old) => old.filter((x) => x.id !== id));

  const moveToWishlist = (item) => {
    remove(item.id);
    if (!wishlist.includes(item.id)) {
      setWishlist((old) => [item.id, ...old]);
    }
    setToast(`${item.name} moved to My Wishlist.`);
  };

  useEffect(() => {
    if (!user?.id) return;
    const savedWl = safeParse(`blendsy-wishlist-${user.id}`, null);
    if (Array.isArray(savedWl)) {
      setWishlist(savedWl);
    } else {
      setWishlist([]);
    }
    const savedPantry = safeParse(`blendsy-pantry-${user.id}`, null);
    if (Array.isArray(savedPantry)) {
      setPantry(savedPantry);
    } else {
      setPantry(samplePantryItems);
    }
    const savedPm = safeParse(`blendsy-payment-methods-${user.id}`, null);
    if (Array.isArray(savedPm)) {
      setPaymentMethods(savedPm);
    } else {
      setPaymentMethods([]);
    }
    setProfile({
      name: user.name || '',
      email: user.email || '',
      phone: user.phone || '',
      address: user.address || '',
      city: user.city || '',
      pin: user.pin || '',
      heat: user.heatPreference || 'Medium',
    });
    setSupportForm((prev) => ({ ...prev, email: prev.email || user.email || '' }));
  }, [user?.id]);

  const toggleWishlist = (id) => {
    setWishlist((old) => {
      const exists = old.some((x) => String(x) === String(id));
      const next = exists ? old.filter((x) => String(x) !== String(id)) : [...old, id];
      if (user?.id) {
        localStorage.setItem(`blendsy-wishlist-${user.id}`, JSON.stringify(next));
      }
      setToast(exists ? 'Removed from My Wishlist' : 'Saved to My Wishlist');
      return next;
    });
  };

  // Hydrate saved formulations / custom blends from Supabase on sign-in
  useEffect(() => {
    if (!isSupabaseConfigured() || !user?.id) return;
    let active = true;
    invokeEdgeFunction('b2b-portal/formulations', { method: 'GET' })
      .then((res) => {
        if (!active || !Array.isArray(res?.formulations)) return;
        const mapped = res.formulations.map((f) => ({
          id: f.id,
          name: f.blend_name,
          totalGrams: Number(f.total_grams || 100),
          price: Number(f.calculated_price || 179),
          packageName: f.package_name || 'Commercial Batch Pouch',
          ingredients: Array.isArray(f.composition) ? f.composition : [],
          status: f.production_status || 'Draft',
          custom: true,
          createdAt: f.created_at,
        }));
        setCustomBlends(mapped);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin && e.origin !== window.location.origin) return;
      const data = e.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'blendsy:add-to-cart' && data.item) {
        add({ ...data.item, custom: true, unit: data.item.unit || `${data.item.totalGrams || 100} g` });
      } else if (data.type === 'blendsy:navigate' && data.to === '/checkout') {
        go('Checkout');
      } else if (data.type === 'blendsy:navigate' && data.to === '/cart') {
        go('Cart');
      } else if (data.type === 'blendsy:save-blend' && data.blend) {
        const tempId =
          data.blend.isEdit && data.blend.id
            ? data.blend.id
            : `blend-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const blendRecord = {
          ...data.blend,
          id: tempId,
          custom: true,
          totalGrams: Number(data.blend.totalGrams || 100),
          price:
            Number(data.blend.price) > 0
              ? Number(data.blend.price)
              : Math.round(149 + Math.max(0, ((Number(data.blend.totalGrams) || 100) - 50) * 0.6)),
          status: data.blend.status || 'Draft',
        };
        setCustomBlends((old) => {
          if (data.blend.isEdit && old.some((x) => x.id === data.blend.id)) {
            return old.map((x) => (x.id === data.blend.id ? { ...x, ...blendRecord } : x));
          }
          return [blendRecord, ...old];
        });
        setToast(mode === 'B2B' ? `Saved "${blendRecord.name}" to Formulations` : `Saved "${blendRecord.name}" to My Blend`);

        if (isSupabaseConfigured() && user?.id) {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(tempId));
          const ep = data.blend.isEdit && isUuid ? `b2b-portal/formulations/${tempId}` : 'b2b-portal/formulations';
          const method = data.blend.isEdit && isUuid ? 'PATCH' : 'POST';
          invokeEdgeFunction(ep, {
            method,
            body: {
              name: blendRecord.name,
              totalGrams: blendRecord.totalGrams,
              packageName: blendRecord.packageName || 'Commercial Batch Pouch',
              ingredients: blendRecord.ingredients || [],
              ownerType: mode === 'B2B' ? 'b2b' : 'customer',
              status: blendRecord.status,
            },
          })
            .then((res) => {
              if (res?.formulation?.id && res.formulation.id !== tempId) {
                setCustomBlends((old) =>
                  old.map((x) =>
                    x.id === tempId
                      ? {
                          ...x,
                          id: res.formulation.id,
                          price: Number(res.formulation.calculated_price || x.price),
                        }
                      : x
                  )
                );
              }
            })
            .catch(() => {});
        } else {
          fetch('/api/blends', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: data.blend.name,
              customerName: user?.name || 'Guest Blender',
              customerEmail: user?.email || '',
              grind: data.blend.grind || 'medium',
              totalGrams: data.blend.totalGrams || 100,
              estimatedPrice: data.blend.price || 199,
              ingredients: data.blend.ingredients || [],
            }),
          }).catch(() => {});
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [user?.id, mode]);

  const submitOrder = async ({
    delivery,
    deliveryOption,
    paymentMethod,
    preferredMethod,
    paymentState = 'Confirmed',
    couponCode = '',
    discount,
    gstTax = 0,
    deliveryFee,
    total,
    unpricedCount,
  }) => {
    const expDate = new Date(
      Date.now() + (deliveryOption === 'express' ? 2 : 4) * 86400000
    ).toLocaleDateString('en-IN');
    const cartSnapshot = [...cart];

    // Force Supabase order creation (checkout-order/create -> strict address check + atomic stock + user_notifications + Sheets)
    if (isSupabaseConfigured()) {
      const sbOrder = await createSupabaseOrder({
        channel: mode === 'B2B' ? 'B2B' : 'D2C',
        items: cartSnapshot,
        deliveryAddress: {
          name: delivery?.name || user?.name || profile?.name || 'Blendsy Customer',
          email: delivery?.email || user?.email || profile?.email || '',
          phone: delivery?.phone || user?.phone || profile?.phone || '',
          line1: delivery?.address || delivery?.line1 || '',
          address: delivery?.address || delivery?.line1 || '',
          city: delivery?.city || '',
          state: delivery?.state || '',
          pincode: delivery?.pin || delivery?.pincode || '',
          pin: delivery?.pin || delivery?.pincode || '',
          formatted_address: delivery?.formatted_address || '',
        },
        deliveryOption,
        couponCode: couponCode || '',
        paymentMethod,
      });

      const resolvedOrder = {
        id: sbOrder.order_id,
        _optimistic: false,
        user_id: user?.id || '',
        userId: user?.id || 'guest',
        date: new Date().toLocaleDateString('en-IN'),
        expectedDelivery: expDate,
        items: cartSnapshot,
        subtotal: Number(sbOrder.subtotal ?? Math.max(0, Number(total || 0) - Number(gstTax || 0) - Number(deliveryFee || 0) + Number(discount || 0))),
        gstTax: Number(sbOrder.gst_tax ?? gstTax ?? 0),
        couponCode: couponCode || '',
        total: Number(sbOrder.total ?? total),
        discount: Number(sbOrder.discount ?? discount ?? 0),
        deliveryFee: Number(sbOrder.delivery_fee ?? deliveryFee ?? 0),
        unpricedCount,
        delivery,
        paymentMethod,
        paymentState: sbOrder.payment_status === 'Paid' ? 'Confirmed' : 'To Pay',
        paymentStatus: sbOrder.payment_status || (paymentMethod === 'Cash on Delivery' ? 'COD_Pending' : 'pending_razorpay'),
        trackingStep: sbOrder.payment_status === 'Paid' ? 1 : 0,
        deliveryStatus: 'Order Placed',
        status: 'Order Placed',
        razorpayOrderId: sbOrder.razorpayOrderId || '',
        amountPaise: Number(sbOrder.amountPaise || sbOrder.amount_paise || 0),
        demoGateway: Boolean(sbOrder.demoGateway),
        preferredMethod: preferredMethod || 'upi',
      };

      setOrders((prev) => [resolvedOrder, ...prev.filter((x) => x.id !== resolvedOrder.id)]);
      if (!sbOrder.demoGateway) {
        setCart([]);
        loadNotifications();
      }

      // Auto-activate live Razorpay Checkout whenever server returns a live Razorpay order (with keyId)
      if (sbOrder.requiresOnlinePayment && sbOrder.razorpayOrderId && !sbOrder.demoGateway && (sbOrder.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID)) {
        launchLiveRazorpayCheckout({
          orderId: sbOrder.order_id,
          razorpayOrderId: sbOrder.razorpayOrderId,
          amountPaise: sbOrder.amountPaise || sbOrder.amount_paise,
          currency: sbOrder.currency || 'INR',
          keyId: sbOrder.keyId,
          preferredMethod,
          customer: {
            name: delivery?.name || user?.name || profile?.name || '',
            email: delivery?.email || user?.email || profile?.email || '',
            phone: delivery?.phone || user?.phone || profile?.phone || '',
          },
          onVerified: () => {
            setToast(`Payment verified for order ${sbOrder.order_id}.`);
            loadNotifications();
            fetchSupabaseCustomerOrders()
              .then((sbOrders) => {
                if (Array.isArray(sbOrders) && sbOrders.length > 0) {
                  setOrders(sbOrders.map(mapSupabaseOrder));
                }
              })
              .catch(() => {});
          },
          onCancelled: () => {
            setToast(`Payment cancelled for order ${sbOrder.order_id}.`);
            fetchSupabaseCustomerOrders()
              .then((sbOrders) => {
                if (Array.isArray(sbOrders)) {
                  setOrders(sbOrders.map(mapSupabaseOrder));
                }
              })
              .catch(() => {});
          },
          onError: (payErr) => {
            setToast(payErr?.message || 'Payment verification failed. Please retry from My Orders.');
          },
        }).catch(() => {});
      }

      // Refresh authoritative order list from Supabase
      fetchSupabaseCustomerOrders()
        .then((sbOrders) => {
          if (Array.isArray(sbOrders) && sbOrders.length > 0) {
            setOrders(sbOrders.map(mapSupabaseOrder));
          }
        })
        .catch(() => {});

      return resolvedOrder;
    }

    const tempId = 'BL-' + Date.now().toString().slice(-6);
    const o = {
      id: tempId,
      _optimistic: true,
      user_id: user?.id || '',
      userId: user?.id || 'guest',
      date: new Date().toLocaleDateString('en-IN'),
      expectedDelivery: expDate,
      items: cartSnapshot,
      total,
      discount,
      gstTax,
      deliveryFee,
      unpricedCount,
      delivery,
      paymentMethod,
      paymentState,
      paymentStatus:
        paymentState === 'To Pay'
          ? 'Pending'
          : paymentMethod === 'Cash on Delivery'
            ? 'COD_Pending'
            : 'pending_razorpay',
      trackingStep: paymentState === 'To Pay' ? 0 : 1,
      deliveryStatus: TRACKING_STAGES[paymentState === 'To Pay' ? 0 : 1],
      status: paymentState === 'To Pay' ? 'Awaiting Payment' : 'Order Placed',
    };
    setOrders((prev) => [o, ...prev]);
    setCart([]);
    pushNotification(`Order ${tempId} placed (${o.paymentStatus}).`);

    // Local SQLite fallback ONLY when Supabase is not configured
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: mode === 'B2B' ? 'B2B' : 'D2C',
        items: cartSnapshot,
        delivery,
        deliveryOption,
        paymentMethod,
        paymentState,
      }),
    })
      .then(() => triggerSheetsSync('order_placed'))
      .catch(() => { });
    return o;
  };

  const submitRfq = async () => {
    if (!form.product || !form.quantity) {
      setToast('Add a product and quantity to continue');
      return;
    }
    const tempId = 'RFQ-' + Date.now().toString().slice(-5);
    const localEntry = { id: tempId, ...form, status: 'Pending' };
    setRfqs((prev) => [localEntry, ...prev]);
    const payloadSnap = { ...form };
    setForm({});
    if (isSupabaseConfigured()) {
      try {
        const res = await invokeEdgeFunction('b2b-portal/requests', {
          method: 'POST',
          body: {
            requestType: 'rfq',
            businessName: payloadSnap.company || business?.name || 'B2B Buyer',
            contactEmail: business?.email || profile?.email || user?.email || '',
            title: `${payloadSnap.product} (${payloadSnap.quantity})`,
            payload: payloadSnap,
          },
        });
        if (res?.request?.id) {
          setRfqs((prev) =>
            prev.map((r) =>
              r.id === tempId ? { ...r, id: res.request.id, status: res.request.status || 'Pending' } : r
            )
          );
        }
      } catch (err) {
        setToast(err?.message || 'Could not save quotation request to server.');
        return;
      }
    } else {
      fetch('/api/b2b/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestType: 'rfq',
          businessName: payloadSnap.company || business?.name || 'B2B Buyer',
          contactEmail: business?.email || profile?.email || '',
          title: `${payloadSnap.product} (${payloadSnap.quantity})`,
          payload: payloadSnap,
        }),
      }).catch(() => {});
    }
    setToast('Quotation request submitted');
  };

  const handleRegisterCreator = async (appForm) => {
    const cleanHandle = '@' + appForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    const accountEmail = String(user?.email || appForm.email || '').trim().toLowerCase();
    let newCreator = {
      id: user?.id || ('creator-' + Date.now()),
      userId: user?.id || '',
      email: accountEmail,
      name: appForm.name.trim(),
      handle: cleanHandle.length >= 3 ? cleanHandle : ('@creator.' + Date.now()),
      avatar: appForm.avatar || '/products/image-10.jpg',
      speciality: appForm.speciality.trim(),
      location: appForm.location?.trim() || '',
      bio: appForm.bio.trim(),
      social: appForm.social || '',
      followers: 0,
      approvalStatus: 'Active Creator',
      isDemo: false,
    };

    if (isSupabaseConfigured() && supabase && user?.id) {
      let persistedRow = null;
      let persistError = null;
      const safeAvatar =
        newCreator.avatar && newCreator.avatar.length <= 200000
          ? newCreator.avatar
          : '/products/image-10.jpg';

      // Primary path: creator-studio/apply Edge Function (persists public.creators + user_roles)
      try {
        const res = await invokeEdgeFunction('creator-studio/apply', {
          method: 'POST',
          body: {
            email: accountEmail,
            userId: user.id,
            name: newCreator.name,
            handle: newCreator.handle,
            bio: newCreator.bio,
            speciality: newCreator.speciality,
            location: newCreator.location,
            avatarUrl: safeAvatar,
            socialLinks: appForm.social || '',
          },
        });
        persistedRow = res?.creator || null;
      } catch (efErr) {
        persistError = efErr;
      }

      // Secondary atomic fallback: SECURITY DEFINER RPC register_self_as_creator
      if (!persistedRow) {
        try {
          const { data: rpcRow, error: rpcErr } = await supabase.rpc('register_self_as_creator', {
            p_name: newCreator.name,
            p_handle: newCreator.handle,
            p_speciality: newCreator.speciality,
            p_location: newCreator.location,
            p_bio: newCreator.bio,
            p_avatar_url: safeAvatar,
            p_social_links: appForm.social || '',
          });
          if (rpcErr) throw rpcErr;
          persistedRow = rpcRow || null;
          persistError = null;
        } catch (rpcErr) {
          persistError = rpcErr;
        }
      }

      // Tertiary direct RLS fallback: upsert directly into public.creators as owner
      if (!persistedRow) {
        try {
          const fallbackHandle = `${newCreator.handle}.${String(user.id).replace(/-/g, '').slice(0, 6)}`;
          const { data: directRow, error: directErr } = await supabase
            .from('creators')
            .upsert(
              {
                user_id: user.id,
                name: newCreator.name,
                handle: fallbackHandle,
                email: newCreator.email,
                avatar_url: safeAvatar,
                speciality: newCreator.speciality,
                location: newCreator.location,
                bio: newCreator.bio,
                social_links: appForm.social || '',
                verified_email: true,
                approval_status: 'approved',
                account_status: 'active',
                invitation_status: 'accepted',
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'user_id' }
            )
            .select('*')
            .single();
          if (directErr) throw directErr;
          persistedRow = directRow || null;
          persistError = null;
        } catch (directErr) {
          persistError = directErr;
        }
      }

      if (persistedRow) {
        newCreator = {
          ...newCreator,
          id: persistedRow.id || newCreator.id,
          userId: persistedRow.user_id || user.id,
          handle: persistedRow.handle || newCreator.handle,
          avatar: persistedRow.avatar_url || newCreator.avatar,
          approvalStatus: 'Active Creator',
        };
        triggerSheetsSync('creator_registered');
      } else if (persistError) {
        setToast(persistError.message || 'Could not save creator profile to Supabase. Please retry.');
        throw persistError;
      }
    }

    setRegisteredCreator(newCreator);
    localStorage.setItem('blendsy-my-creator-profile', JSON.stringify(newCreator));
    const nextCreators = [newCreator, ...creators.filter((c) => c.userId !== newCreator.userId && c.id !== newCreator.id)];
    setCreators(nextCreators);
    localStorage.setItem('blendsy-creators', JSON.stringify(nextCreators));

    if (user) {
      const updatedUser = {
        ...user,
        isVerifiedCreator: true,
        creatorId: newCreator.id,
        roles: Array.from(new Set([...(user.roles || ['customer']), 'creator'])),
        creatorProfile: newCreator,
      };
      setUser(updatedUser);
      localStorage.setItem('blendsy-current-user', JSON.stringify(updatedUser));
    }
  };

  const saveQuickBlend = () => {
    if (!blendName.trim()) {
      setToast('Enter a blend name');
      return;
    }
    const newBlend = {
      id: 'blend-' + Date.now(),
      name: blendName.trim(),
      totalGrams: 100,
      custom: true,
      ingredients: [],
      createdAt: new Date().toISOString(),
    };
    setCustomBlends((old) => [newBlend, ...old]);
    setToast(`"${newBlend.name}" saved to My Blend`);
  };

  const openNewBlendLab = () => {
    setBlendLabSession({ mode: 'new', blend: null, nonce: Date.now() });
    go('Blend Lab');
  };

  const editBlendInStudio = (b) => {
    setBlendLabSession({ mode: 'edit', blend: b, nonce: Date.now() });
    go('Blend Lab');
  };

  const duplicateBlend = (b) => {
    const tempId = `blend-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const copy = {
      ...b,
      id: tempId,
      name: `${b.name} (Copy)`,
      ingredients: Array.isArray(b.ingredients) ? b.ingredients.map((i) => ({ ...i })) : [],
      version: (b.version || 1) + 1,
      status: 'Draft',
      createdAt: new Date().toISOString(),
    };
    setCustomBlends((old) => [copy, ...old]);
    setToast(`Duplicated "${b.name}"`);
    if (isSupabaseConfigured() && user?.id) {
      invokeEdgeFunction('b2b-portal/formulations', {
        method: 'POST',
        body: {
          name: copy.name,
          totalGrams: copy.totalGrams || 100,
          packageName: copy.packageName || 'Commercial Batch Pouch',
          ingredients: copy.ingredients,
          ownerType: mode === 'B2B' ? 'b2b' : 'customer',
          status: 'Draft',
        },
      })
        .then((res) => {
          if (res?.formulation?.id) {
            setCustomBlends((old) =>
              old.map((x) => (x.id === tempId ? { ...x, id: res.formulation.id } : x))
            );
          }
        })
        .catch(() => {});
    }
  };

  const deleteBlend = (id) => {
    setCustomBlends((old) => old.filter((b) => b.id !== id));
    setToast('Blend removed');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id));
    if (isSupabaseConfigured() && user?.id && isUuid) {
      invokeEdgeFunction(`b2b-portal/formulations/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    }
  };

  const updateBlendStage = (id, nextStage) => {
    setCustomBlends((old) => old.map((b) => (b.id === id ? { ...b, status: nextStage } : b)));
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id));
    if (isSupabaseConfigured() && user?.id && isUuid) {
      invokeEdgeFunction(`b2b-portal/formulations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status: nextStage },
      }).catch(() => {});
    }
  };

  const reorderBlend = (b) => {
    const totalG = Number(b.totalGrams || 100);
    const computedPrice =
      Number(b.price) > 0 ? Number(b.price) : Math.round(149 + Math.max(0, (totalG - 50) * 0.6));
    add({
      ...b,
      id: b.id,
      name: b.name,
      kind: 'Custom Blend',
      unit: b.unit || `${totalG} g`,
      custom: true,
      price: computedPrice,
      ingredients: Array.isArray(b.ingredients) ? b.ingredients.map((i) => ({ ...i })) : [],
    });
    go('Cart');
  };

  const reorderFromHistory = (order) => {
    const items = Array.isArray(order?.items) ? order.items : [];
    if (items.length === 0) {
      setToast('No reorderable line items found on this order.');
      return;
    }
    let addedCount = 0;
    let skipped = 0;
    items.forEach((it) => {
      const live = allProducts.find(
        (p) => (it.id !== undefined && String(p.id) === String(it.id)) || p.name === it.name
      );
      if (live && live.inStock === false) {
        skipped += 1;
      } else {
        const isBulkUnit = /bulk|kg|quote/i.test(String(it.unit || ''));
        const itemToAdd = live
          ? {
              ...live,
              unit: it.unit || live.unit,
              price: isBulkUnit && Number(it.price) > 0 ? Number(it.price) : live.price,
            }
          : it;
        add(itemToAdd, Number(it.qty) || 1);
        addedCount += 1;
      }
    });
    if (skipped > 0) {
      setToast(`${addedCount} item(s) added. ${skipped} unavailable item(s) skipped.`);
    }
    go('Cart');
  };

  const openProduct = (p) => {
    setSelectedProduct(p);
    trackProductEvent('product_click', p);
    trackProductEvent('product_view', p);
    go('Product details');
  };

  const openRecipe = (r) => {
    setSelectedRecipe(r);
    go('Recipe details');
  };

  const openCreator = (creatorId) => {
    setSelectedCreatorId(creatorId);
    go('Creator profile');
  };

  const openReel = (reelId) => {
    go('Blendio');
    window.setTimeout(() => {
      document.getElementById(`blendio-${reelId}`)?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const selectHomeCategory = (kind) => {
    setCategory(kind);
    go('Explore');
  };

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth <= 767;
      setIsMobileViewport(mobile);
      if (!mobile) setMobileOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      wasMobileOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      if (window.innerWidth <= 767) {
        document.body.style.overflow = 'hidden';
      }
      const rafId = window.requestAnimationFrame(() => {
        drawerCloseBtnRef.current?.focus();
      });
      const onKeyDown = (e) => {
        if (e.key === 'Escape') setMobileOpen(false);
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.cancelAnimationFrame(rafId);
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', onKeyDown);
      };
    }
    if (wasMobileOpenRef.current) {
      wasMobileOpenRef.current = false;
      hamburgerBtnRef.current?.focus();
    }
    return undefined;
  }, [mobileOpen]);

  const navD = [
    ['Home', Home, '/animated icon/home.mp4'],
    ['Explore', Compass, '/animated icon/explore.png'],
    ['Fresh Gallery', Leaf, '/animated icon/fresh.mp4'],
    ['Blendio', Clapperboard, '/animated icon/blendio.mp4'],
    ['Blend Lab', SlidersHorizontal, '/animated icon/blend lab.mp4'],
    ['Blend Creators', ChefHat, '/animated icon/creator.mp4'],
    ['My Blend', FlaskConical, '/animated icon/my blends.mp4'],
    ['My Pantry', Archive, '/animated icon/pantry.mp4'],
    ['My Wishlist', Heart, '/animated icon/wishlist.mp4'],
    ['Recipes', Leaf, '/animated icon/recipes.mp4'],
    ['My Orders', ClipboardList, '/animated icon/online-order.mp4'],
    ['Payment', Wallet, '/animated icon/payment.mp4'],
    ['Profile', UserRound, '/animated icon/profile.mp4'],
  ];

  const d2cDrawerGroups = [
    {
      title: 'D2C',
      items: [
        ['Home', 'Home', Home, '/animated icon/home.mp4'],
        ['Explore', 'Explore', Compass, '/animated icon/explore.png'],
        ['Blend Lab', 'Blend Lab', SlidersHorizontal, '/animated icon/blend lab.mp4'],
        ['Fresh Gallery', 'Fresh Gallery', Leaf, '/animated icon/fresh.mp4'],
        ['My Blend', 'My Blend', FlaskConical, '/animated icon/my blends.mp4'],
        ['My Pantry', 'My Pantry', Archive, '/animated icon/pantry.mp4', true],
        ['My Wishlist', 'My Wishlist', Heart, '/animated icon/wishlist.mp4'],
        ['Recipes', 'Recipes', Leaf, '/animated icon/recipes.mp4'],
        ['My Orders', 'My Orders', ClipboardList, '/animated icon/online-order.mp4'],
        ['Payment', 'Payment', Wallet, '/animated icon/payment.mp4'],
        ['Profile', 'Profile', UserRound, '/animated icon/profile.mp4'],
      ],
    },
    {
      title: 'Discover',
      items: [
        ['Blendio', 'Blendio', Clapperboard, '/animated icon/blendio.mp4'],
        ...(!user?.isVerifiedCreator
          ? [
              ['Blend Creators', 'Blend Creators', ChefHat, '/animated icon/creator.mp4'],
              ['Creator registration', 'Join as Creator', BadgeCheck, ''],
            ]
          : []),
      ],
    },
    {
      title: 'Help',
      items: [
        ['Help & support', 'Support', Headphones, ''],
        ['FAQs', 'FAQs', CircleHelp, ''],
      ],
    },
  ];

  const navB = [
    ['Business overview', LayoutDashboard, '/animated icon/home.mp4'],
    ['Wholesale catalogue', Boxes, '/animated icon/explore.png'],
    ['Bulk orders', PackageCheck, '/animated icon/bulk order.mp4'],
    ['Blend Lab', SlidersHorizontal, '/animated icon/blend lab.mp4'],
    ['Formulations', ClipboardList, '/animated icon/my blends.mp4'],
    ['Request a quote', FileText, '/animated icon/request quote.mp4'],
    ['Samples', FlaskConical, '/animated icon/sample.mp4'],
    ['Private label', Tags, '/animated icon/private label.mp4'],
    ['Orders & invoices', Truck, '/animated icon/delivery-truck.mp4'],
    ['Inventory', Boxes, '/animated icon/inventory.mp4'],
    ['Business profile', Building2, '/animated icon/profile.mp4'],
  ];

  const navCreator = [
    ['Creator Dashboard', LayoutDashboard],
    ['Add Product', Package],
    ['My Products', Boxes],
    ['Product Submissions', ClipboardList],
    ['Product Performance', ChartNoAxesCombined],
    ['Creator Analytics', ChartNoAxesCombined],
    ['Creator Collections', Archive],
    ['Creator Campaigns', Tags],
    ['Earnings and Commissions', Wallet],
    ['Creator Notifications', Bell],
    ['Creator Profile and Settings', UserRound],
  ];

  const nav = mode === 'B2B' ? navB : mode === 'CREATOR' && user?.isVerifiedCreator ? navCreator : navD;
  const isWelcome = page === 'Welcome';

  if (authMode) {
    return (
      <AuthScreen
        onAuthenticated={handleAuthenticated}
        onContinueGuest={() => {
          setAuthMode(false);
          if (!mode) setShowExpModal(true);
        }}
        guestCart={cart}
        guestWishlist={wishlist}
      />
    );
  }

  if (isWelcome || !mode) {
    return (
      <div className="welcome">
        {/* Splash screen slot: user-supplied HTML splash will integrate cleanly prior to this entry */}
        <div className="welcome-top">
          <Logo />
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span className="eyebrow">CRAFTED FOR EVERY KIND OF KITCHEN</span>
            <button type="button" className="btn light sm" onClick={() => setAuthMode(true)}>
              <AnimatedIcon src="/animated icon/signinregister.mp4" fallback={LogIn} size={20} active />
              <span>{user ? user.name : 'Sign in'}</span>
            </button>
          </div>
        </div>
        <div className="welcome-hero">
          <div className="welcome-copy">
            <span className="eyebrow">THE ART OF THE PERFECT BLEND</span>
            <h1>
              Make room for
              <br />
              <em>more flavour.</em>
            </h1>
            <p>
              Discover, create and customise spice blends that make every meal unmistakably
              yours—for home kitchens and wholesale partners.
            </p>
            <div className="welcome-actions">
              <button type="button" className="btn primary" onClick={() => choose('D2C')}>
                Shop for yourself <ArrowRight size={17} />
              </button>
              <button type="button" className="btn dark" onClick={() => choose('B2B')}>
                Blendsy for business <ArrowRight size={17} />
              </button>
            </div>
            <div className="welcome-note">
              <span>
                <Leaf size={15} /> Thoughtfully sourced
              </span>
              <span>
                <FlaskConical size={15} /> Made your way
              </span>
            </div>
          </div>
          <div className="welcome-art">
            <div className="art-circle" />
            <img
              src="/products/belndsy_jar-removebg-preview.png"
              alt="Blendsy signature spice jar"
              className="welcome-jar-img"
            />
            <div className="art-caption">Small batch · Big flavour</div>
          </div>
        </div>
        <div className="welcome-bottom">
          <span>BLENDSY — SPICE YOUR WAY</span>
          <span>ONE BRAND. TWO EXPERIENCES.</span>
        </div>
        {showExpModal && (
          <ExperienceSwitcherModal
            currentMode={mode || 'D2C'}
            onConfirm={choose}
            onClose={() => setShowExpModal(false)}
          />
        )}
      </div>
    );
  }

  const isStackInnerPage =
    mode === 'D2C'
      ? !ROOT_D2C_TABS.includes(page) && page !== 'Welcome'
      : !ROOT_B2B_TABS.includes(page) && page !== 'Welcome';

  const b2bNavGroups = [
    {
      title: 'BUSINESS',
      items: [
        ['Business profile', Building2, '/animated icon/profile.mp4'],
        ['Business Partner Network', Network, '/animated icon/buisness partner network.mp4'],
      ],
    },
    {
      title: 'PRODUCTS & CUSTOMIZATION',
      items: [
        ['Wholesale catalogue', Boxes, '/animated icon/explore.png'],
        ['Blend Lab', SlidersHorizontal, '/animated icon/blend lab.mp4'],
        ['Formulations', ClipboardList, '/animated icon/my blends.mp4'],
        ['Private label', Tags, '/animated icon/private label.mp4'],
        ['Custom Manufacturing Requests', Factory, '/animated icon/custom manufacturing.mp4'],
        ['Quality & Traceability', ShieldCheck, '/animated icon/quality and tracability.mp4'],
      ],
    },
    {
      title: 'PROCUREMENT',
      items: [
        ['Bulk orders', PackageCheck, '/animated icon/bulk order.mp4'],
        ['Request a quote', FileText, '/animated icon/request quote.mp4'],
        ['Samples', FlaskConical, '/animated icon/sample.mp4'],
        ['Orders & invoices', Truck, '/animated icon/delivery-truck.mp4'],
        ['Inventory', Boxes, '/animated icon/inventory.mp4'],
      ],
    },
    {
      title: 'BUSINESS GROWTH',
      items: [
        ['Distributor & Export Partnerships', Globe2, '/animated icon/distributor and export.png'],
        ['Business Support Centre', Headphones, '/animated icon/business support.mp4'],
      ],
    },
  ];

  const hideMobileBottomBar =
    page === 'Checkout' || page === 'Product details';

  const d2cBottomTabs = [
    { id: 'Home', label: 'Home', Icon: Home, anim: '/animated icon/home.mp4' },
    { id: 'Explore', label: 'Explore', Icon: Compass, anim: '/animated icon/explore.png' },
    { id: 'Blend Lab', label: 'Blend Lab', Icon: SlidersHorizontal, anim: '/animated icon/blend lab.mp4', center: true },
    { id: 'Blendio', label: 'Blendio', Icon: Clapperboard, anim: '/animated icon/blendio.mp4' },
    { id: 'Blend Creators', label: 'Creator', Icon: ChefHat, anim: '/animated icon/creator.mp4' },
  ];

  const b2bBottomTabs = [
    { id: 'Wholesale catalogue', label: 'Catalogue', Icon: Boxes, anim: '/animated icon/explore.png' },
    { id: 'Orders & invoices', label: 'Orders', Icon: Truck, anim: '/animated icon/delivery-truck.mp4' },
    { id: 'Bulk orders', label: 'Bulk', Icon: PackageCheck, anim: '/animated icon/bulk order.mp4', center: true },
    { id: 'Inventory', label: 'Inventory', Icon: Boxes, anim: '/animated icon/inventory.mp4' },
    { id: 'Business Support Centre', label: 'Support', Icon: Headphones, anim: '/animated icon/business support.mp4' },
  ];

  const creatorBottomTabs = [
    { id: 'Creator Dashboard', label: 'Studio', Icon: LayoutDashboard, anim: '' },
    { id: 'My Products', label: 'Products', Icon: Package, anim: '' },
    { id: 'Add Product', label: 'Add Blend', Icon: FlaskConical, anim: '', center: true },
    { id: 'Creator Analytics', label: 'Analytics', Icon: ChartNoAxesCombined, anim: '' },
    { id: 'Earnings and Commissions', label: 'Earnings', Icon: Wallet, anim: '' },
  ];

  const activeBottomTabs =
    mode === 'CREATOR' ? creatorBottomTabs : mode === 'B2B' ? b2bBottomTabs : d2cBottomTabs;

  // Secondary B2B shortcuts not duplicated in the 5-tab bottom bar (all 15 modules remain accessible via bottom bar + top strip + drawer)
  const b2bTopTabs = [
    { id: 'Request a quote', label: 'Quotes' },
    { id: 'Samples', label: 'Samples' },
    { id: 'Private label', label: 'Private Label' },
    { id: 'Formulations', label: 'Formulations' },
    { id: 'Orders & invoices', label: 'Orders' },
    { id: 'Quality & Traceability', label: 'Quality' },
    { id: 'Custom Manufacturing Requests', label: 'Manufacturing' },
    { id: 'Business Partner Network', label: 'Partners' },
    { id: 'Distributor & Export Partnerships', label: 'Export' },
  ];

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${!hideMobileBottomBar ? 'has-mobile-bottom-nav' : ''}`}>
      <aside
        id="blendsy-nav-drawer"
        aria-label="Main navigation"
        role={isMobileViewport && mobileOpen ? 'dialog' : undefined}
        aria-modal={isMobileViewport && mobileOpen ? 'true' : undefined}
        className={`sidebar ${mobileOpen ? 'open' : ''} ${sidebarCollapsed ? 'collapsed' : ''}`}
        data-testid="app-sidebar"
      >
        <div className="side-head">
          {sidebarCollapsed ? (
            <button
              type="button"
              className="collapsed-logo-btn"
              onClick={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Home')}
              title="Blendsy Home"
              aria-label="Blendsy Home"
            >
              <img src={blendsyHeaderMark} alt="Blendsy" />
            </button>
          ) : (
            <Logo />
          )}
          <button
            ref={drawerCloseBtnRef}
            type="button"
            className="icon-btn mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X />
          </button>
        </div>
        <div className="mode-switch-wrap">
          <span className="mode-switch-caption">WORKSPACE</span>
          <div className="mode-switch">
            <button
              type="button"
              className={mode === 'D2C' ? 'active' : ''}
              onClick={() => choose('D2C')}
            >
              D2C
            </button>
            {user?.isVerifiedCreator && (
              <button
                type="button"
                className={mode === 'CREATOR' ? 'active' : ''}
                onClick={() => choose('CREATOR')}
              >
                Creator
              </button>
            )}
            <button
              type="button"
              className={mode === 'B2B' ? 'active' : ''}
              onClick={() => choose('B2B')}
            >
              B2B
            </button>
          </div>
        </div>
        {mode !== 'D2C' && (
          <div className="nav-label">
            {mode === 'B2B' ? 'BUSINESS WORKSPACE' : 'CREATOR WORKSPACE'}
          </div>
        )}
        <nav aria-label="Primary navigation">
          {mode === 'B2B' ? (
            b2bNavGroups.map((group) => {
              const isOpen = openB2bGroups[group.title] !== false;
              return (
                <div className="nav-group" key={group.title}>
                  <button
                    type="button"
                    className={`nav-group-toggle ${isOpen ? 'open' : ''}`}
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenB2bGroups((g) => ({ ...g, [group.title]: !isOpen }))
                    }
                  >
                    <span>{group.title}</span>
                    <ChevronDown size={13} />
                  </button>
                  {isOpen &&
                    group.items.map(([label, Icon, animSrc]) => (
                      <button
                        type="button"
                        key={label}
                        className={`nav-item ${page === label ? 'selected' : ''}`}
                        title={label}
                        aria-label={label}
                        onClick={() => go(label)}
                      >
                        <AnimatedIcon
                          src={animSrc}
                          fallback={Icon}
                          size={22}
                          active={page === label}
                        />
                        <span>{label}</span>
                      </button>
                    ))}
                </div>
              );
            })
          ) : mode === 'CREATOR' && user?.isVerifiedCreator ? (
            nav.map(([label, Icon, animSrc]) => (
              <button
                type="button"
                key={label}
                className={`nav-item ${page === label ? 'selected' : ''}`}
                title={label}
                aria-label={label}
                onClick={() => go(label)}
              >
                <AnimatedIcon
                  src={animSrc}
                  fallback={Icon}
                  size={24}
                  active={page === label}
                />
                <span>{label}</span>
              </button>
            ))
          ) : (
            d2cDrawerGroups.map((group) => (
              <div className="drawer-nav-group" key={group.title}>
                <div className="drawer-group-label">{group.title}</div>
                {group.items.map(([targetPage, displayLabel, Icon, animSrc, desktopOnly]) => (
                  <button
                    type="button"
                    key={targetPage}
                    className={`nav-item ${page === targetPage ? 'selected' : ''} ${
                      desktopOnly ? 'desktop-only-nav' : ''
                    }`}
                    title={displayLabel}
                    aria-label={displayLabel}
                    onClick={() => (targetPage === 'Blend Lab' ? openNewBlendLab() : go(targetPage))}
                  >
                    <AnimatedIcon
                      src={animSrc}
                      fallback={Icon}
                      size={22}
                      active={page === targetPage}
                    />
                    <span>{displayLabel}</span>
                  </button>
                ))}
              </div>
            ))
          )}
        </nav>
        <div className="side-bottom">
          {mode !== 'D2C' && (
            <div className="help-card">
              <div className="help-icon">
                <CircleHelp size={17} />
              </div>
              <b>Need a hand?</b>
              <span>We&apos;re here to help you blend.</span>
              <button type="button" onClick={() => go('Help & support')}>
                Get support <ArrowUpRight size={14} />
              </button>
            </div>
          )}
          <button
            type="button"
            className="nav-item"
            onClick={() => setShowExpModal(true)}
          >
            <SlidersHorizontal size={18} />
            <span>Switch experience</span>
          </button>
          {user ? (
            mode === 'CREATOR' ? (
              <button type="button" className="nav-item" onClick={handleLogout}>
                <LogOut size={18} />
                <span>Sign out</span>
              </button>
            ) : null
          ) : (
            <button type="button" className="nav-item" onClick={() => setAuthMode(true)}>
              <AnimatedIcon src="/animated icon/signinregister.mp4" fallback={LogIn} size={24} />
              <span>Sign in / Register</span>
            </button>
          )}
        </div>
      </aside>

      {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              ref={hamburgerBtnRef}
              type="button"
              className="icon-btn hamburger-toggle"
              data-testid="hamburger-menu-btn"
              aria-controls="blendsy-nav-drawer"
              aria-expanded={isMobileViewport ? mobileOpen : !sidebarCollapsed}
              onClick={() => {
                if (window.innerWidth <= 767) {
                  setMobileOpen((o) => !o);
                } else {
                  setSidebarCollapsed((c) => !c);
                }
              }}
              aria-label="Toggle navigation menu"
              title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
            >
              <Menu size={19} />
            </button>
            <button
              type="button"
              className="mobile-header-logo topbar-brand-mark"
              onClick={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Home')}
              aria-label="Blendsy Home"
              title="Blendsy Home"
            >
              <img src={blendsyHeaderMark} alt="Blendsy" />
            </button>
            <div className="crumb">
              <span className="crumb-page">{page}</span>
            </div>
          </div>
          <div className="top-actions">
            <button
              type="button"
              className="icon-btn search-top"
              aria-label="Search catalogue"
              onClick={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              className="cart-top"
              onClick={() => go('Cart')}
              aria-label="Open cart"
            >
              <AnimatedIcon src="/animated icon/cart.mp4" fallback={ShoppingBag} size={20} active={cart.length > 0 || page === 'Cart'} />
              <span className="cart-top-label">Cart</span>
              {cart.length > 0 && (() => {
                const totalCartQty = cart.reduce((s, x) => s + x.qty, 0);
                return (
                  <b key={totalCartQty} className="num-tabular" title={`${totalCartQty} items in cart`}>
                    {totalCartQty > 99 ? '99+' : totalCartQty}
                  </b>
                );
              })()}
            </button>
            <div ref={notifWrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
              <button
                type="button"
                className="icon-btn notif-bell-btn"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                data-testid="header-notif-bell"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) loadNotifications();
                }}
              >
                <AnimatedIcon
                  src="/animated icon/notification.mp4"
                  fallback={Bell}
                  size={21}
                  active={page === 'All Notifications' || unreadNotifCount > 0}
                />
                {unreadNotifCount > 0 && (
                  <span className="notif-count-badge num-tabular" data-testid="notif-unread-badge">
                    {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  data-testid="header-notif-popover"
                  role="dialog"
                  aria-label="Recent notifications"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 10px)',
                    right: 0,
                    width: 'min(360px, 90vw)',
                    background: '#fffdf9',
                    border: '1px solid #e6dccf',
                    borderRadius: 14,
                    boxShadow: '0 14px 36px rgba(41, 32, 29, 0.16)',
                    zIndex: 120,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderBottom: '1px solid #efe6da',
                      background: '#faf4ec',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <b style={{ fontSize: 13.5, color: '#29201D' }}>Notifications</b>
                      {unreadNotifCount > 0 && (
                        <span
                          className="num-tabular"
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            background: '#B64B35',
                            color: '#fff',
                            borderRadius: 999,
                            padding: '1px 7px',
                          }}
                        >
                          {unreadNotifCount} new
                        </span>
                      )}
                    </div>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        className="text-link"
                        style={{ fontSize: 11.5 }}
                        onClick={() => markAllNotificationsRead()}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '22px 16px', textAlign: 'center', fontSize: 12.5, color: '#7a6b60' }}>
                        No notifications yet. Order bills, shipment updates, and Blend Lab alerts appear here.
                      </div>
                    ) : (
                      notifications.slice(0, 8).map((n) => {
                        const isUnread = !n.is_read;
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={async () => {
                              if (isUnread) await markNotificationRead(n.id);
                              setNotifOpen(false);
                              if (n.destination) go(n.destination);
                              else go('All Notifications');
                            }}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              border: 0,
                              borderBottom: '1px solid #f1e9de',
                              background: isUnread ? '#fff7f2' : '#fffdf9',
                              padding: '10px 14px',
                              cursor: 'pointer',
                              display: 'block',
                              fontFamily: 'inherit',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                              {isUnread && (
                                <span
                                  style={{
                                    width: 7,
                                    height: 7,
                                    borderRadius: 999,
                                    background: '#B64B35',
                                    flexShrink: 0,
                                  }}
                                />
                              )}
                              <b style={{ fontSize: 12.5, color: '#29201D', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {n.title}
                              </b>
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: '#64564d',
                                lineHeight: 1.35,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {n.description}
                            </div>
                            {n.created_at && (
                              <div style={{ fontSize: 10.5, color: '#948377', marginTop: 3 }}>
                                {new Date(n.created_at).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div style={{ padding: '9px 14px', borderTop: '1px solid #efe6da', background: '#faf4ec', textAlign: 'center' }}>
                    <button
                      type="button"
                      className="text-link"
                      data-testid="notif-popover-view-all"
                      style={{ fontSize: 12.5, fontWeight: 700 }}
                      onClick={() => go('All Notifications')}
                    >
                      View All Notifications ({notifications.length}) →
                    </button>
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              className="avatar"
              aria-label="Account profile"
              data-testid="header-profile-btn"
              onClick={() => {
                if (mode !== 'D2C') {
                  setMode('D2C');
                  localStorage.setItem('blendsy-mode', 'D2C');
                  if (window.location.pathname.startsWith('/creator')) {
                    window.history.pushState({}, '', '/');
                  }
                }
                go('Profile');
              }}
            >
              {user?.name ? user.name[0].toUpperCase() : mode === 'B2B' ? 'B' : 'D'}
            </button>
          </div>
        </header>

        {mode === 'B2B' && (
          <div className="b2b-mobile-tabs-wrap">
            <MobileTopTabs
              tabs={b2bTopTabs}
              active={page}
              onSelect={(id) => go(id)}
              ariaLabel="B2B workspace sections"
            />
          </div>
        )}

        <div className="page-wrap">
          <Suspense fallback={null}>
          {mode === 'D2C' &&
            ['Home', 'Explore', 'Fresh Gallery', 'Blend Creators', 'Recipes'].includes(page) &&
            liveBanners.find((b) => b.placement === 'shared_announcement') && (() => {
              const ann = liveBanners.find((b) => b.placement === 'shared_announcement');
              return (
                <div
                  className="blendsy-live-announcement"
                  style={{ background: ann.bg_color || 'var(--espresso)' }}
                >
                  <span>{ann.title}</span>
                  {ann.cta_text && (
                    <button
                      type="button"
                      className="blendsy-live-announcement-cta"
                      onClick={() => {
                        trackEvent('banner_click', 'banner', ann.id);
                        go(ann.cta_target || 'Explore');
                      }}
                    >
                      {ann.cta_text} →
                    </button>
                  )}
                </div>
              );
            })()}

          {page === 'Home' && mode === 'D2C' && (
            <HomeShowcase
              go={go}
              add={add}
              saved={wishlist}
              toggleSave={toggleWishlist}
              onOpenProduct={openProduct}
              onSelectCategory={selectHomeCategory}
              onOpenRecipe={openRecipe}
              onOpenReel={openReel}
              liveProducts={liveProducts}
              liveBanners={liveBanners}
              liveCollections={liveCollections}
              trackEvent={trackEvent}
              isVerifiedCreator={Boolean(user?.isVerifiedCreator || registeredCreator)}
            />
          )}

          {page === 'Explore' && (
            <ExplorePage
              query={query}
              setQuery={setQuery}
              category={category}
              setCategory={setCategory}
              add={add}
              saved={wishlist}
              toggleSave={toggleWishlist}
              onOpenProduct={openProduct}
              liveProducts={liveProducts}
              creatorBlends={creatorBlends}
              creators={creators}
              go={go}
              setToast={setToast}
            />
          )}

          {page === 'Blendio' && (
            <ReelsPage
              onOpenProduct={openProduct}
              onOpenRecipe={openRecipe}
              onOpenCreator={openCreator}
              add={add}
              liveProducts={liveProducts}
            />
          )}

          {page === 'Fresh Gallery' && (
            <FreshGalleryPage
              liveProducts={liveProducts}
              onOpenProduct={openProduct}
              go={go}
            />
          )}

          {page === 'Blend Creators' && (
            <BlendCreatorsPage
              creators={creators}
              creatorBlends={creatorBlends}
              wishlist={wishlist}
              toggleWishlist={toggleWishlist}
              add={add}
              onOpenProduct={openProduct}
              onOpenCreator={openCreator}
              onOpenReel={openReel}
              onOpenRecipe={openRecipe}
              follows={creatorFollows}
              toggleFollow={(id) => {
                const next = creatorFollows.includes(id)
                  ? creatorFollows.filter((x) => x !== id)
                  : [...creatorFollows, id];
                setCreatorFollows(next);
                localStorage.setItem('blendsy-creator-follows', JSON.stringify(next));
              }}
              goRegister={() => go('Creator registration')}
              goDashboard={() => choose('CREATOR')}
              isRegisteredCreator={Boolean(user?.isVerifiedCreator || registeredCreator)}
            />
          )}

          {page === 'Creator profile' && (
            <CreatorProfilePage
              creator={creators.find((c) => c.id === selectedCreatorId) || creators[0]}
              blends={creatorBlends}
              wishlist={wishlist}
              toggleWishlist={toggleWishlist}
              add={add}
              onOpenProduct={openProduct}
              onOpenReel={openReel}
              onOpenRecipe={openRecipe}
              onBack={() => go('Blend Creators')}
              follows={creatorFollows}
              user={user}
              setToast={setToast}
              toggleFollow={(id) => {
                const next = creatorFollows.includes(id)
                  ? creatorFollows.filter((x) => x !== id)
                  : [...creatorFollows, id];
                setCreatorFollows(next);
                localStorage.setItem('blendsy-creator-follows', JSON.stringify(next));
              }}
            />
          )}

          {page === 'Creator registration' && !user?.isVerifiedCreator && !registeredCreator && (
            <CreatorRegisterPage
              onSubmitCreator={handleRegisterCreator}
              goDashboard={() => choose('CREATOR')}
              setToast={setToast}
            />
          )}

          {(page === 'Creator dashboard' || CREATOR_NAV_SECTIONS.includes(page)) && (
            <CreatorStudioWorkspace
              user={user}
              activeSection={page}
              onNavigateSection={(sec) => go(sec)}
              onRequireAuth={() => setAuthMode(true)}
              onInviteAccepted={refreshAuthSession}
              goHome={() => choose('D2C')}
              setToast={setToast}
              notifications={notifications}
              onMarkNotificationRead={markNotificationRead}
              onMarkAllNotificationsRead={markAllNotificationsRead}
              onRefreshNotifications={loadNotifications}
            />
          )}

          {page === 'My Wishlist' && (
            <WishlistPage
              wishlist={wishlist}
              allProducts={allProducts}
              toggleWishlist={toggleWishlist}
              add={add}
              onOpenProduct={openProduct}
              goExplore={() => go('Explore')}
              setToast={setToast}
            />
          )}

          {page === 'Product details' && selectedProduct && (
            <ProductDetailsPage
              product={selectedProduct}
              add={add}
              onBuyNow={(item, q) => {
                add(item, q);
                go('Checkout');
              }}
              saved={wishlist}
              toggleSave={toggleWishlist}
              onBack={() =>
                go(
                  selectedProduct.creatorId
                    ? 'Blend Creators'
                    : mode === 'B2B'
                      ? 'Wholesale catalogue'
                      : 'Explore'
                )
              }
              onGoStudio={() => go('Blend Lab')}
            />
          )}

          {page === 'Blend Lab' && (
            <div className="blend-page" data-testid="original-blend-lab">
              <div className="studio-frame studio-frame-full">
                <iframe
                  ref={blendIframeRef}
                  key={`blend-lab-${blendLabSession.nonce}`}
                  title="Blendsy 3D Blend Lab"
                  src="/blend-lab.html"
                  data-testid="blend-lab-iframe"
                  onLoad={() => {
                    try {
                      blendIframeRef.current?.contentWindow?.postMessage(
                        {
                          type: 'blendsy:init-blend',
                          mode: blendLabSession.mode,
                          blend: blendLabSession.blend,
                        },
                        window.location.origin
                      );
                    } catch {
                      // ignore cross-origin issues
                    }
                  }}
                />
              </div>
            </div>
          )}

          {page === 'All Notifications' && (
            <NotificationsPage
              notifications={notifications}
              loading={notificationsLoading}
              onMarkRead={markNotificationRead}
              onMarkAllRead={markAllNotificationsRead}
              onOpenDestination={(dest) => go(dest)}
            />
          )}

          {(page === 'Cart' || page === 'Checkout') && (
            <CartAndCheckout
              page={page}
              cart={cart}
              allProducts={allProducts}
              savedPaymentMethods={paymentMethods}
              profile={profile}
              mode={mode}
              updateQty={updateQty}
              remove={remove}
              moveToWishlist={moveToWishlist}
              go={go}
              onSubmitOrder={submitOrder}
              onPaymentVerified={(orderId, verifyRes) => {
                setCart([]);
                setToast(`Order & Payment Confirmed — #${orderId} (${verifyRes?.razorpay_payment_id || 'Razorpay'})`);
                setOrders((prev) =>
                  prev.map((o) =>
                    o.id === orderId
                      ? {
                          ...o,
                          paymentStatus: 'Paid',
                          paymentState: 'Confirmed',
                          trackingStep: Math.max(1, Number(o.trackingStep || 0)),
                          paymentMethod: verifyRes?.paymentMethodLabel || o.paymentMethod,
                        }
                      : o
                  )
                );
                loadNotifications();
                fetchSupabaseCustomerOrders()
                  .then((sbOrders) => {
                    if (Array.isArray(sbOrders) && sbOrders.length > 0) {
                      setOrders(sbOrders.map(mapSupabaseOrder));
                    }
                  })
                  .catch(() => {});
                go('My Orders');
              }}
              onPaymentCancelled={() => {
                fetchSupabaseCustomerOrders()
                  .then((sbOrders) => {
                    if (Array.isArray(sbOrders)) {
                      setOrders(sbOrders.map(mapSupabaseOrder));
                    }
                  })
                  .catch(() => {});
              }}
              setToast={setToast}
            />
          )}

          {page === 'My Orders' && (
            <OrdersPage
              orders={orders}
              setOrders={setOrders}
              mode={mode}
              go={go}
              onReorder={reorderFromHistory}
              pushNotification={pushNotification}
              setToast={setToast}
            />
          )}

          {page === 'Payment' && (
            <MyCardPage
              methods={paymentMethods}
              setMethods={setPaymentMethods}
              setToast={setToast}
              user={user}
              orders={orders}
              go={go}
            />
          )}

          {page === 'My Blend' && (
            <MyBlendsPage
              customBlends={customBlends}
              onEditBlend={editBlendInStudio}
              onDuplicateBlend={duplicateBlend}
              onDeleteBlend={deleteBlend}
              onReorderBlend={reorderBlend}
              goStudio={openNewBlendLab}
            />
          )}

          {page === 'My Pantry' && (
            <MyPantryPage
              pantry={pantry}
              setPantry={setPantry}
              add={add}
              onOpenRecipe={openRecipe}
              goStudio={() => go('Blend Lab')}
              go={go}
              setToast={setToast}
              user={user}
              onRequireAuth={() => setAuthMode(true)}
              liveProducts={liveProducts}
              onRefreshNotifications={loadNotifications}
            />
          )}

          {page === 'Recipes' && <RecipesPage onOpenRecipe={openRecipe} />}

          {page === 'Recipe details' && selectedRecipe && (
            <RecipeDetailPage
              recipe={selectedRecipe}
              add={add}
              onBack={() => go('Recipes')}
              onOpenProduct={openProduct}
              liveProducts={liveProducts}
            />
          )}

          {page === 'Profile' && (
            <ProfilePage
              profile={profile}
              setProfile={setProfile}
              savedCount={wishlist.length}
              blendsCount={customBlends.length}
              go={go}
              setToast={setToast}
              onLogout={handleLogout}
              user={user}
            />
          )}

          {page === 'Careers' && <CareersPage setToast={setToast} />}

          {['About Us', 'FAQs', 'Shipping', 'Returns', 'Privacy Policy', 'Terms & Conditions'].includes(
            page
          ) && <CompanyInfoPage page={page} go={go} />}

          {page === 'Business overview' && mode === 'B2B' && (
            <BusinessOverviewPage
              orders={orders}
              rfqs={rfqs}
              customBlends={customBlends}
              inventory={inventory}
              go={go}
              add={add}
              saved={wishlist}
              toggleSave={toggleWishlist}
              onOpenProduct={openProduct}
              liveProducts={liveProducts}
              liveBanners={liveBanners}
              liveCollections={liveCollections}
              trackEvent={trackEvent}
              isVerifiedCreator={Boolean(user?.isVerifiedCreator || registeredCreator)}
            />
          )}

          {page === 'Wholesale catalogue' && (
            <WholesaleCataloguePage
              query={query}
              setQuery={setQuery}
              category={category}
              setCategory={setCategory}
              add={add}
              saved={wishlist}
              toggleSave={toggleWishlist}
              go={go}
              onOpenProduct={openProduct}
              liveProducts={liveProducts}
            />
          )}

          {page === 'Bulk orders' && (
            <BulkOrdersPage add={add} go={go} setToast={setToast} liveProducts={liveProducts} user={user} />
          )}

          {page === 'Request a quote' && (
            <RequestQuotePage
              form={form}
              setForm={setForm}
              rfqs={rfqs}
              setRfqs={setRfqs}
              submitRfq={submitRfq}
              setToast={setToast}
              user={user}
              onAcceptQuoteToCheckout={(quoteItem, qty) => {
                add(quoteItem, qty);
                go('Checkout');
              }}
            />
          )}

          {page === 'Formulations' && (
            <FormulationsPage
              customBlends={customBlends}
              onDuplicateBlend={duplicateBlend}
              onDeleteBlend={deleteBlend}
              onReorderBlend={reorderBlend}
              onUpdateStage={updateBlendStage}
              goStudio={openNewBlendLab}
            />
          )}

          {page === 'Samples' && (
            <SamplesPage
              samples={samples}
              setSamples={setSamples}
              setToast={setToast}
              user={user}
              liveProducts={liveProducts}
            />
          )}

          {page === 'Private label' && (
            <PrivateLabelPage setToast={setToast} user={user} liveProducts={liveProducts} />
          )}

          {page === 'Orders & invoices' && (
            <B2BOrdersPage
              orders={orders}
              go={go}
              onReorder={reorderFromHistory}
              setToast={setToast}
            />
          )}

          {page === 'Inventory' && (
            <InventoryPage
              inventory={inventory}
              setInventory={setInventory}
              add={add}
              setToast={setToast}
              liveProducts={liveProducts}
              user={user}
            />
          )}

          {page === 'Business profile' && (
            <BusinessProfilePage
              business={business}
              setBusiness={setBusiness}
              setToast={setToast}
              user={user}
            />
          )}

          {page === 'Business Partner Network' && (
            <BusinessPartnerNetworkPage go={go} setToast={setToast} user={user} />
          )}

          {page === 'Custom Manufacturing Requests' && (
            <CustomManufacturingPage customBlends={customBlends} go={go} setToast={setToast} user={user} />
          )}

          {page === 'Quality & Traceability' && (
            <QualityTraceabilityPage setToast={setToast} user={user} />
          )}

          {page === 'Distributor & Export Partnerships' && (
            <DistributorExportPage setToast={setToast} user={user} />
          )}

          {page === 'Business Support Centre' && (
            <BusinessSupportCentrePage go={go} setToast={setToast} user={user} />
          )}

          {page === 'Help & support' && (
            <>
              <PageIntro
                eyebrow="WE'RE HERE FOR YOU"
                title="How can we help?"
                desc="Send a message or business enquiry to the Blendsy support team."
              />
              <form
                className="form-card"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!supportForm.email.includes('@') || !supportForm.topic.trim() || !supportForm.message.trim()) {
                    setToast('Enter a valid email, topic, and message.');
                    return;
                  }
                  try {
                    let ticketId = '';
                    if (isSupabaseConfigured() && user?.id) {
                      const res = await invokeEdgeFunction('b2b-portal/tickets', {
                        method: 'POST',
                        body: {
                          source: mode === 'B2B' ? 'B2B' : 'D2C',
                          name: user?.name || profile?.name || 'Customer',
                          email: supportForm.email.trim(),
                          category: mode === 'B2B' ? 'Business Enquiry' : 'General Support',
                          subject: supportForm.topic.trim(),
                          message: supportForm.message.trim(),
                        },
                      });
                      ticketId = res?.ticket?.id || 'TKT';
                    } else {
                      const res = await fetch('/api/support/tickets', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          source: mode === 'B2B' ? 'B2B' : 'D2C',
                          name: user?.name || profile?.name || 'Customer',
                          email: supportForm.email,
                          subject: supportForm.topic,
                          message: supportForm.message,
                        }),
                      });
                      if (!res.ok) throw new Error('Could not submit ticket');
                      const data = await res.json();
                      ticketId = data.id;
                    }
                    setSupportForm({ email: user?.email || '', topic: '', message: '' });
                    setToast(`Support ticket ${ticketId} submitted to Blendsy team.`);
                  } catch (err) {
                    setToast(err?.message || 'Could not reach support server. Please try again.');
                  }
                }}
              >
                <div className="form-grid">
                  <Field
                    label="Your email *"
                    type="email"
                    placeholder="you@example.com"
                    value={supportForm.email}
                    onChange={(v) => setSupportForm({ ...supportForm, email: v })}
                  />
                  <Field
                    label="Topic *"
                    placeholder="Order / product / business enquiry"
                    value={supportForm.topic}
                    onChange={(v) => setSupportForm({ ...supportForm, topic: v })}
                  />
                  <div className="field wide">
                    <label>Message *</label>
                    <textarea
                      rows="5"
                      placeholder="Tell us how we can help..."
                      value={supportForm.message}
                      onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                    />
                  </div>
                </div>
                <button type="submit" className="btn primary">
                  Send message <MessageCircle size={16} />
                </button>
              </form>
            </>
          )}
          </Suspense>
        </div>

        <footer className="footer">
          <div className="footer-six-grid">
            <div className="footer-col">
              <b>Explore</b>
              <button type="button" onClick={() => go('Home')}>Home</button>
              <button type="button" onClick={() => go('Explore')}>Shop</button>
              <button type="button" onClick={() => go('Fresh Gallery')}>Fresh Gallery</button>
              <button type="button" onClick={() => go('Recipes')}>Recipes</button>
              <button type="button" onClick={() => go('Blend Lab')}>Blend Lab</button>
              <button type="button" onClick={() => go('Blendio')}>Blendio</button>
            </div>
            <div className="footer-col">
              <b>My Blendsy</b>
              <button type="button" onClick={() => go('My Pantry')}>My Pantry</button>
              <button type="button" onClick={() => go('My Orders')}>My Orders</button>
              <button type="button" onClick={() => go('My Wishlist')}>My Wishlist</button>
              <button type="button" onClick={() => go('Payment')}>Payment</button>
            </div>
            <div className="footer-col">
              <b>Discover</b>
              {!(user?.isVerifiedCreator || registeredCreator) ? (
                <>
                  <button type="button" onClick={() => go('Blend Creators')}>Blend Creators</button>
                  <button type="button" onClick={() => go('Creator registration')}>
                    Become a Creator
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => choose('CREATOR')}>
                  Creator Studio
                </button>
              )}
              <button type="button" onClick={() => go('My Blend')}>My Blend</button>
            </div>
            <div className="footer-col">
              <b>Business</b>
              <button type="button" onClick={() => choose('B2B')}>B2B / Wholesale</button>
              <button type="button" onClick={() => go('Help & support')}>
                Business Enquiries
              </button>
              <button type="button" onClick={() => setShowExpModal(true)}>
                Switch Experience
              </button>
            </div>
            <div className="footer-col">
              <b>Company</b>
              <button type="button" onClick={() => go('About Us')}>About Us</button>
              <button type="button" onClick={() => go('Careers')}>Careers</button>
              <button type="button" onClick={() => go('Help & support')}>Contact Us</button>
            </div>
            <div className="footer-col">
              <b>Help</b>
              <button type="button" onClick={() => go('FAQs')}>FAQs</button>
              <button type="button" onClick={() => go('Shipping')}>Shipping</button>
              <button type="button" onClick={() => go('Returns')}>Returns</button>
              <button type="button" onClick={() => go('Privacy Policy')}>Privacy Policy</button>
              <button type="button" onClick={() => go('Terms & Conditions')}>
                Terms &amp; Conditions
              </button>
            </div>
          </div>
          <div className="footer-bottom">
            <span>Thoughtfully blended. Always.</span>
            <span>© 2026 BLENDSY · Sandbox Prototype</span>
          </div>
        </footer>
      </main>

      {!hideMobileBottomBar && (
        <nav className="mobile-bottom-nav" aria-label="Primary mobile navigation">
          {activeBottomTabs.map(({ id, label, Icon, anim, center }) => {
            const isActive =
              page === id ||
              (id === 'Blend Creators' &&
                (page === 'Creator profile' || page === 'Creator registration' || page === 'Creator Dashboard'));
            return (
              <button
                key={id}
                type="button"
                className={`mob-tab-btn ${isActive ? 'active' : ''} ${center ? 'is-center' : ''}`}
                onClick={() => (id === 'Blend Lab' ? openNewBlendLab() : go(id))}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="mob-tab-icon">
                  <AnimatedIcon src={anim} fallback={Icon} size={center ? 22 : 20} active={isActive} />
                </span>
                <span className="mob-tab-label">{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {showExpModal && (
        <ExperienceSwitcherModal
          currentMode={mode}
          onConfirm={choose}
          onClose={() => setShowExpModal(false)}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
    </div>
  );
}

function RootPortalSwitch() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [blockedNotice, setBlockedNotice] = useState('');
  const [isRecoveryFlow, setIsRecoveryFlow] = useState(() => {
    const h = window.location.hash || '';
    const s = window.location.search || '';
    const p = window.location.pathname || '';
    return h.includes('type=recovery') || s.includes('type=recovery') || p === '/reset-password';
  });
  const [forceLoginPrompt, setForceLoginPrompt] = useState(() => {
    // Every newly opened browser tab/link shows the Email + Password login screen first,
    // while refreshing (F5) an already-signed-in tab keeps the user in their workspace!
    try {
      return !sessionStorage.getItem('blendsy_tab_verified');
    } catch {
      return false;
    }
  });

  const [curPath, setCurPath] = useState(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));
  const isDedicatedAdminLogin = curPath === '/admin/login' || curPath === '/admin/staff-login';

  useEffect(() => {
    const onPop = () => setCurPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    let active = true;
    const authSub =
      isSupabaseConfigured() && supabase
        ? supabase.auth.onAuthStateChange((event) => {
            if (!active) return;
            if (event === 'PASSWORD_RECOVERY') {
              setIsRecoveryFlow(true);
              setForceLoginPrompt(true);
              setChecking(false);
            }
          })
        : null;
    const resolveSession = async () => {
      if (isSupabaseConfigured()) {
        // Purge any legacy local SQLite usr-... session from localStorage
        const cached = safeParse('blendsy-current-user', null);
        if (cached?.id && String(cached.id).startsWith('usr-')) {
          localStorage.removeItem('blendsy-current-user');
        }
        return hydrateSupabaseSession();
      }
      try {
        const r = await fetch('/api/auth/session', { credentials: 'same-origin' });
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (r.ok && ct.includes('application/json')) return await r.json();
        const adm = await fetch('/api/admin/auth/me', { credentials: 'same-origin' });
        if (adm.ok) {
          const ad = await adm.json();
          if (ad?.admin) {
            return {
              authenticated: true,
              accountType: 'admin',
              redirectTo: ad.admin.isStaff ? '/admin/staff-dashboard' : '/admin/dashboard',
              admin: ad.admin,
            };
          }
        }
        const usr = await fetch('/api/auth/me', { credentials: 'same-origin' });
        if (usr.ok) {
          const ud = await usr.json();
          if (ud?.user) {
            const accountType = ud.user.isVerifiedCreator ? 'creator' : ud.user.role === 'b2b' ? 'b2b' : 'customer';
            return { authenticated: true, accountType, redirectTo: accountType === 'creator' ? '/creator' : '/', user: ud.user, state: ud.state };
          }
        }
        return { authenticated: false };
      } catch {
        return { authenticated: false };
      }
    };

    resolveSession()
      .then((data) => {
        if (!active) return;
        const s = data && data.authenticated ? data : { authenticated: false };
        const p = window.location.pathname;
        if (s.authenticated) {
          if (p.startsWith('/admin') && s.accountType !== 'admin') {
            setForceLoginPrompt(true);
            setBlockedNotice('Sign in with an authorized Admin email and password to open the Admin Portal.');
          } else if (p.startsWith('/creator') && s.accountType !== 'creator') {
            setForceLoginPrompt(true);
            setBlockedNotice('Sign in with a verified Creator email and password to open the Creator Workspace.');
          } else {
            if (s.accountType === 'admin' && !p.startsWith('/admin')) {
              window.history.replaceState({}, '', s.redirectTo || '/admin/dashboard');
            } else if (s.accountType === 'creator') {
              if (s.user) localStorage.setItem('blendsy-current-user', JSON.stringify(s.user));
              localStorage.setItem('blendsy-mode', p.startsWith('/creator') ? 'CREATOR' : (localStorage.getItem('blendsy-mode') || 'CREATOR'));
            } else {
              if (s.user) localStorage.setItem('blendsy-current-user', JSON.stringify(s.user));
              localStorage.setItem('blendsy-mode', s.accountType === 'b2b' ? 'B2B' : 'D2C');
            }
          }
        } else {
          localStorage.removeItem('blendsy-current-user');
        }
        setSession(s);
      })
      .catch(() => {
        if (active) setSession({ authenticated: false });
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
      authSub?.data?.subscription?.unsubscribe?.();
    };
  }, []);

  const handleGlobalLogout = () => {
    signOutSupabaseWithSync();
    if (!isSupabaseConfigured()) {
      fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => { });
    }
    try {
      sessionStorage.removeItem('blendsy_tab_verified');
    } catch {
      // ignore
    }
    [
      'blendsy-orders',
      'blendsy-current-user',
      'blendsy-my-creator-profile',
      'blendsy-creator-draft',
      'blendsy-rfqs',
      'blendsy-samples',
      'blendsy-private-label',
      'blendsy-inventory',
      'blendsy-inventory-history',
      'blendsy-business',
      'blendsy-b2b-docs',
      'blendsy-b2b-team',
      'blendsy-b2b-drafts',
      'blendsy-b2b-schedules',
      'blendsy-b2b-partners',
      'blendsy-b2b-mfg',
      'blendsy-b2b-export',
      'blendsy-b2b-tickets',
      'blendsy-formulation-statuses',
      'blendsy-custom-blends',
      'blendsy-saved',
      'blendsy-pantry',
      'blendsy-cart',
      'blendsy-profile',
      'blendsy-payment-methods',
      'blendsy-reel-likes',
      'blendsy-reel-saves',
      'blendsy-reel-follows',
      'blendsy-reel-comments',
    ].forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('blendsy-mode', 'D2C');
    window.history.replaceState({}, '', '/');
    setBlockedNotice('');
    setForceLoginPrompt(true);
    setSession({ authenticated: false });
  };

  if (isDedicatedAdminLogin && (!session?.authenticated || forceLoginPrompt)) {
    return (
      <Suspense fallback={<div className="auth-shell"><div className="auth-card" style={{ textAlign: 'center', padding: 36 }}><Logo /><p className="muted" style={{ marginTop: 14 }}>Loading Admin Portal...</p></div></div>}>
        <AdminApp onGlobalLogout={handleGlobalLogout} />
      </Suspense>
    );
  }

  if (checking) {
    return (
      <div className="auth-shell">
        <div className="auth-card" style={{ textAlign: 'center', padding: 36 }}>
          <Logo />
          <p className="muted" style={{ marginTop: 14 }}>Verifying your Blendsy session...</p>
        </div>
      </div>
    );
  }

  if (isRecoveryFlow) {
    return (
      <AuthScreen
        requireLogin
        initialTab="reset"
        isRecoveryLink
        targetNotice="Enter your new password below to finish resetting your Blendsy account."
        onPasswordResetComplete={() => {
          setIsRecoveryFlow(false);
          setForceLoginPrompt(true);
          setSession({ authenticated: false });
          window.history.replaceState({}, '', '/');
        }}
        onAuthenticated={() => {
          setIsRecoveryFlow(false);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  if (!session?.authenticated || forceLoginPrompt) {
    const handleAuthSuccess = (payload) => {
      try {
        sessionStorage.setItem('blendsy_tab_verified', '1');
      } catch {
        // ignore
      }
      setForceLoginPrompt(false);
      setBlockedNotice('');
      if (payload.accountType === 'admin') {
        const dest = payload.redirectTo || '/admin/dashboard';
        window.history.pushState({}, '', dest);
        setSession({ authenticated: true, accountType: 'admin', redirectTo: dest, admin: payload.admin });
        return;
      }
      const cleanUser = { ...payload };
      const synced = cleanUser.syncedState;
      delete cleanUser.syncedState;
      localStorage.setItem('blendsy-current-user', JSON.stringify(cleanUser));
      if (cleanUser.isVerifiedCreator && cleanUser.creatorProfile) {
        localStorage.setItem('blendsy-my-creator-profile', JSON.stringify(cleanUser.creatorProfile));
      } else {
        localStorage.removeItem('blendsy-my-creator-profile');
      }
      const acctType = payload.accountType || (cleanUser.isVerifiedCreator ? 'creator' : cleanUser.role === 'b2b' ? 'b2b' : 'customer');
      const keepFreshGallery = window.location.pathname.startsWith('/fresh-gallery');
      const dest = acctType === 'creator' ? '/creator' : keepFreshGallery ? '/fresh-gallery' : '/';
      localStorage.setItem('blendsy-mode', acctType === 'creator' ? 'CREATOR' : acctType === 'b2b' ? 'B2B' : 'D2C');
      window.history.pushState({}, '', dest);
      setSession({
        authenticated: true,
        accountType: acctType,
        redirectTo: dest,
        user: cleanUser,
        state: synced,
      });
    };

    const notice =
      blockedNotice ||
      (curPath.startsWith('/admin')
        ? 'Sign in with your Admin email and password to open the Blendsy Admin Portal.'
        : curPath.startsWith('/creator')
          ? 'Sign in with your Verified Creator email and password to open the Creator Workspace.'
          : 'Sign in with your Blendsy email and password. Your authorized workspace loads automatically.');
    return (
      <AuthScreen
        requireLogin
        targetNotice={notice}
        guestCart={safeParse('blendsy-cart', [])}
        guestWishlist={safeParse('blendsy-saved', [])}
        onAuthenticated={handleAuthSuccess}
      />
    );
  }

  if (session.accountType === 'admin') {
    return (
      <Suspense fallback={<div className="auth-shell"><div className="auth-card" style={{ textAlign: 'center', padding: 36 }}><Logo /><p className="muted" style={{ marginTop: 14 }}>Loading Admin Portal...</p></div></div>}>
        <AdminApp initialAdmin={session.admin} onGlobalLogout={handleGlobalLogout} />
      </Suspense>
    );
  }

  return (
    <App
      key={`${session.user?.id || 'u'}-${session.accountType}`}
      initialSession={session}
      onGlobalLogout={handleGlobalLogout}
      blockedNotice={blockedNotice}
    />
  );
}

createRoot(document.getElementById('root')).render(<RootPortalSwitch />);
