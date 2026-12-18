import React, { useEffect, useState } from 'react';
import { MobileOtpVerifier } from './MobileOtpVerifier';
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  Film,
  FolderKanban,
  ImagePlus,
  KeyRound,
  Lightbulb,
  Lock,
  Megaphone,
  Package,
  Plus,
  Send,
  Settings,
  ShoppingCart,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { money } from '../data/catalog';
import { Empty, Field, PageIntro } from './SharedUI';
import { invokeEdgeFunction, isSupabaseConfigured } from '../services/supabaseClient';
import { triggerSheetsSync } from '../services/sheetsSyncService';
import { uploadProductImage, uploadUserAvatar } from '../services/storageService';

export const CREATOR_NAV_SECTIONS = [
  'Creator Dashboard',
  'Add Product',
  'My Products',
  'Product Submissions',
  'Product Performance',
  'Creator Analytics',
  'Creator Collections',
  'Creator Campaigns',
  'Earnings and Commissions',
  'Creator Notifications',
  'Creator Profile and Settings',
];

const CATEGORIES = [
  'Regional & Traditional',
  'Signature Masalas',
  'Everyday Cooking',
  'Experimental & Fusion',
  'Whole Spices',
  'Ground Spices',
  'Seasonings',
];

const EMPTY_FORM = {
  name: '',
  description: '',
  category: 'Regional & Traditional',
  ingredients: '',
  images: ['/products/garam masala.png'],
  videoUrl: '',
  variantsText: '100 g Glass Jar: 249, 250 g Refill Pouch: 549',
  suggestedPrice: '249',
  benefits: '',
  recipeSuggestions: '',
  usp: '',
  creatorNotes: '',
};

function parseVariants(text, fallbackPrice) {
  const parts = String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [{ pack: '100 g Glass Jar', price: Number(fallbackPrice || 249) }];
  return parts.map((p) => {
    const [pack, pr] = p.split(':').map((x) => x.trim());
    return { pack: pack || '100 g', price: Number(pr) || Number(fallbackPrice || 249) };
  });
}

function formatVariants(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return '100 g Glass Jar: 249';
  return arr.map((v) => (typeof v === 'string' ? v : `${v.pack}: ${v.price}`)).join(', ');
}

function statusBadgeStyle(status) {
  if (status === 'Published' || status === 'Approved') return { background: '#e7f6ee', color: '#1f6f4a' };
  if (status === 'Changes Requested') return { background: '#fff3e0', color: '#b45309' };
  if (status === 'Rejected') return { background: '#fdeae6', color: '#a62b1c' };
  if (status === 'Submitted' || status === 'Under Review') return { background: '#eef4ff', color: '#1d4ed8' };
  return { background: '#f4eee6', color: '#5c4638' };
}

export function CreatorAccessRestrictedGuard({ user, onRequireAuth, onInviteAccepted, goHome, setToast }) {
  const [inviteToken, setInviteToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const redeemInvite = async (e) => {
    e.preventDefault();
    if (!inviteToken.trim()) return;
    setErr('');
    setSubmitting(true);
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction('creator-studio/accept-invite', {
          method: 'POST',
          body: { inviteToken: inviteToken.trim() },
        });
      } else {
        const res = await fetch('/api/creator/accept-invite', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ inviteToken: inviteToken.trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not verify creator invitation.');
      }
      setToast?.('Creator invitation verified! Welcome to your Blendsy Creator Workspace.');
      onInviteAccepted?.();
    } catch (error) {
      setErr(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="form-card" data-testid="creator-access-restricted" style={{ maxWidth: 580, margin: '36px auto', textAlign: 'center', padding: 34 }}>
      <div style={{ width: 54, height: 54, borderRadius: '50%', background: '#fdeae6', color: '#a62b1c', display: 'grid', placeItems: 'center', margin: '0 auto 14px' }}>
        <Lock size={24} />
      </div>
      <span className="eyebrow" style={{ color: '#a62b1c' }}>VERIFIED CREATOR ACCESS REQUIRED</span>
      <h2 style={{ margin: '6px 0 10px' }}>Authorized Creators Only</h2>
      <p className="muted" style={{ marginBottom: 20 }}>
        The Creator Workspace is restricted to admin-approved Blendsy creators with a verified email invitation. Normal customer accounts cannot access creator routes.
      </p>

      {!user ? (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" onClick={onRequireAuth}>
            Sign in with Verified Creator Account
          </button>
          <button type="button" className="btn light" onClick={goHome}>
            Return to D2C Storefront
          </button>
        </div>
      ) : (
        <>
          {user.isVerifiedCreator === undefined && (
            <div
              data-testid="stale-backend-hint"
              style={{ background: '#fff7eb', border: '1px solid #ecc995', borderRadius: 10, padding: '10px 14px', textAlign: 'left', fontSize: 12.5, color: '#6b4a1f', marginBottom: 14 }}
            >
              <strong>Your Blendsy backend server looks outdated.</strong> It did not report creator status for{' '}
              {user.email}. Stop the running server and start it again with <code>npm run server</code>, then press
              “Re-check my access”.
            </div>
          )}
          <button
            type="button"
            className="btn primary sm"
            style={{ marginBottom: 14 }}
            onClick={() => onInviteAccepted?.()}
          >
            Re-check my access
          </button>
          <form onSubmit={redeemInvite} style={{ background: '#faf6f0', padding: 16, borderRadius: 12, border: '1px solid #eadfd1', textAlign: 'left', marginBottom: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
              <KeyRound size={13} style={{ verticalAlign: -2 }} /> Have a Creator Invitation Token for {user.email}?
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
                placeholder="CRT-INV-..."
                style={{ flex: 1, minWidth: 200 }}
              />
              <button type="submit" className="btn primary sm" disabled={submitting}>
                {submitting ? 'Verifying...' : 'Verify & Activate'}
              </button>
            </div>
            {err && <div className="auth-error" style={{ marginTop: 8 }}>{err}</div>}
          </form>
          <button type="button" className="btn light" onClick={goHome}>
            Return to D2C Storefront
          </button>
        </>
      )}
    </div>
  );
}

export function CreatorStudioWorkspace({
  user,
  activeSection = 'Creator Dashboard',
  onNavigateSection,
  onRequireAuth,
  onInviteAccepted,
  goHome,
  setToast,
  notifications: liveNotifications = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onRefreshNotifications,
}) {
  const [workspace, setWorkspace] = useState(null);
  const [notifFilter, setNotifFilter] = useState('all'); // 'all' | 'unread' | 'read'
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editingStatus, setEditingStatus] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Analytics filters
  const [range, setRange] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [analytics, setAnalytics] = useState(null);

  // Collections & Campaigns forms
  const [collForm, setCollForm] = useState({ title: '', description: '' });
  const [campForm, setCampForm] = useState({ title: '', campaignType: 'Seasonal Drop', discountCode: '', startsAt: '', endsAt: '' });
  const [profileForm, setProfileForm] = useState({ name: '', speciality: '', location: '', bio: '', socialLinks: '', avatar: '' });

  const section = activeSection === 'Creator dashboard' ? 'Creator Dashboard' : activeSection;
  const goSec = (sec) => onNavigateSection?.(sec);

  const loadWorkspace = async (r = range, s = customStart, e = customEnd) => {
    if (!user?.isVerifiedCreator) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range: r });
      if (r === 'custom' && s && e) {
        qs.set('startDate', s);
        qs.set('endDate', e);
      }
      let data = null;
      if (isSupabaseConfigured()) {
        data = await invokeEdgeFunction(`creator-studio/workspace?${qs.toString()}`, { method: 'GET' });
      } else {
        const res = await fetch(`/api/creator/workspace?${qs.toString()}`, { credentials: 'include' });
        if (res.ok) data = await res.json().catch(() => ({}));
      }
      if (data) {
        setWorkspace(data);
        setAnalytics(data.analytics);
        setProfileForm({
          name: data.creator?.name || '',
          speciality: data.creator?.speciality || '',
          location: data.creator?.location || '',
          bio: data.creator?.bio || '',
          socialLinks: data.creator?.social_links || '',
          avatar: data.creator?.avatar || data.creator?.avatar_url || '/products/image-10.jpg',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [user?.id, user?.isVerifiedCreator, range]);

  if (!user || !user.isVerifiedCreator) {
    return (
      <div className="form-card" style={{ maxWidth: 560, margin: '36px auto', textAlign: 'center', padding: 34 }}>
        <span className="eyebrow">CREATOR STUDIO</span>
        <h2 style={{ margin: '6px 0 10px' }}>Join as a Blendsy Creator</h2>
        <p className="muted" style={{ marginBottom: 20 }}>
          Complete the quick Creator registration form to unlock the Creator workspace tab between D2C and B2B.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => onNavigateSection?.('Creator registration')}
          >
            Fill Join as Creator Form
          </button>
          <button type="button" className="btn light" onClick={goHome}>
            Return to D2C Storefront
          </button>
        </div>
      </div>
    );
  }

  const handleMediaUpload = async (file, kind) => {
    if (!file) return;
    if (isSupabaseConfigured() && (kind === 'image' || kind === 'avatar')) {
      try {
        const res =
          kind === 'avatar'
            ? await uploadUserAvatar(file, { userId: user?.id || 'creator' })
            : await uploadProductImage(file, { folder: 'creators' });
        if (kind === 'image') {
          setForm((f) => ({ ...f, images: [res.url, ...f.images.filter((i) => i !== '/products/garam masala.png')] }));
        } else {
          setProfileForm((p) => ({ ...p, avatar: res.url }));
        }
        setToast?.('Media uploaded successfully.');
      } catch (err) {
        setToast?.(err.message || 'Upload failed.');
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await fetch('/api/creator/upload', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl: reader.result }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Upload failed.');
        if (kind === 'image') {
          setForm((f) => ({ ...f, images: [data.url, ...f.images.filter((i) => i !== '/products/garam masala.png')] }));
        } else if (kind === 'avatar') {
          setProfileForm((p) => ({ ...p, avatar: data.url }));
        } else {
          setForm((f) => ({ ...f, videoUrl: data.url }));
        }
        setToast?.('Media uploaded successfully.');
      } catch (err) {
        setToast?.(err.message);
      }
    };
    reader.readAsDataURL(file);
  };

  const startNewProduct = () => {
    setEditingId(null);
    setEditingStatus('');
    setForm(EMPTY_FORM);
    goSec('Add Product');
  };

  const startEditSubmission = (sub) => {
    setEditingId(sub.id);
    setEditingStatus(sub.status);
    setForm({
      name: sub.name || '',
      description: sub.description || '',
      category: sub.category || 'Regional & Traditional',
      ingredients: (sub.ingredients || []).join(', '),
      images: sub.images?.length ? sub.images : ['/products/garam masala.png'],
      videoUrl: sub.videoUrl || '',
      variantsText: formatVariants(sub.variants),
      suggestedPrice: String(sub.suggestedPrice || 249),
      benefits: (sub.benefits || []).join('\n'),
      recipeSuggestions: (sub.recipeSuggestions || []).join('\n'),
      usp: sub.usp || '',
      creatorNotes: sub.creatorNotes || '',
    });
    goSec('Add Product');
  };

  const submitProduct = async (saveAsDraft = false) => {
    if (!form.name.trim()) {
      setToast?.('Product name is required.');
      return;
    }
    const parsedPrice = Number(form.suggestedPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setToast?.('Enter a valid suggested price greater than ₹0.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category,
        ingredients: form.ingredients.split(',').map((s) => s.trim()).filter(Boolean),
        images: form.images,
        videoUrl: form.videoUrl.trim(),
        variants: parseVariants(form.variantsText, form.suggestedPrice),
        suggestedPrice: Number(form.suggestedPrice || 0),
        benefits: form.benefits.split('\n').map((s) => s.trim()).filter(Boolean),
        recipeSuggestions: form.recipeSuggestions.split('\n').map((s) => s.trim()).filter(Boolean),
        usp: form.usp.trim(),
        creatorNotes: form.creatorNotes.trim(),
        saveAsDraft,
        submitForApproval: !saveAsDraft,
        resubmit: Boolean(editingId && editingStatus === 'Changes Requested' && !saveAsDraft),
      };
      const method = editingId ? 'PATCH' : 'POST';
      if (isSupabaseConfigured()) {
        const ep = editingId ? `creator-studio/products/${editingId}` : 'creator-studio/products';
        await invokeEdgeFunction(ep, { method, body: payload });
      } else {
        const url = editingId ? `/api/creator/products/${editingId}` : '/api/creator/products';
        const res = await fetch(url, {
          method,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not save product.');
      }
      setToast?.(
        saveAsDraft
          ? 'Product saved as Draft.'
          : editingStatus === 'Changes Requested'
            ? 'Corrections applied & resubmitted for Admin review.'
            : 'Product submitted for Admin approval!'
      );
      setEditingId(null);
      setEditingStatus('');
      setForm(EMPTY_FORM);
      await loadWorkspace();
      goSec(saveAsDraft ? 'My Products' : 'Product Submissions');
    } catch (err) {
      setToast?.(err.message);
    } finally {
      setSaving(false);
    }
  };

  const submitExistingToAdmin = async (sub) => {
    if (!sub?.id) return;
    setSaving(true);
    try {
      const payload = {
        submitForApproval: true,
        resubmit: sub.status === 'Changes Requested',
      };
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction(`creator-studio/products/${sub.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        const res = await fetch(`/api/creator/products/${sub.id}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not submit product to Admin.');
      }
      setToast?.(`"${sub.name}" sent directly to Admin for approval!`);
      await loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not submit product to Admin.');
    } finally {
      setSaving(false);
    }
  };

  const createCollection = async (e) => {
    e.preventDefault();
    if (!collForm.title.trim()) return;
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction('creator-studio/collections', { method: 'POST', body: collForm });
      } else {
        const res = await fetch('/api/creator/collections', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(collForm),
        });
        if (!res.ok) throw new Error('Could not create collection.');
      }
      setCollForm({ title: '', description: '' });
      setToast?.('Creator collection created.');
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not create collection.');
    }
  };

  const deleteCollection = async (id) => {
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction(`creator-studio/collections/${id}`, { method: 'DELETE' });
      } else {
        await fetch(`/api/creator/collections/${id}`, { method: 'DELETE', credentials: 'include' });
      }
      setToast?.('Collection removed.');
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not remove collection.');
    }
  };

  const createCampaign = async (e) => {
    e.preventDefault();
    if (!campForm.title.trim()) return;
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction('creator-studio/campaigns', { method: 'POST', body: campForm });
      } else {
        const res = await fetch('/api/creator/campaigns', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(campForm),
        });
        if (!res.ok) throw new Error('Could not launch campaign.');
      }
      setCampForm({ title: '', campaignType: 'Seasonal Drop', discountCode: '', startsAt: '', endsAt: '' });
      setToast?.('Creator campaign launched.');
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not launch campaign.');
    }
  };

  const toggleCampaignStatus = async (cp) => {
    if (!cp?.id) return;
    const nextStatus = cp.status === 'Active' ? 'Paused' : 'Active';
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction(`creator-studio/campaigns/${cp.id}`, {
          method: 'PATCH',
          body: { status: nextStatus },
        });
      }
      setToast?.(`Campaign "${cp.title}" set to ${nextStatus}.`);
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not update campaign.');
    }
  };

  const deleteCampaign = async (id) => {
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction(`creator-studio/campaigns/${id}`, { method: 'DELETE' });
      }
      setToast?.('Campaign removed.');
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not remove campaign.');
    }
  };

  useEffect(() => {
    if (section === 'Creator Notifications') {
      onRefreshNotifications?.();
      loadWorkspace();
    }
  }, [section]);

  const mergedNotifications = (() => {
    const byId = new Map();
    for (const n of liveNotifications || []) {
      if (n?.id) byId.set(String(n.id), n);
    }
    for (const n of workspace?.notifications || []) {
      if (n?.id && !byId.has(String(n.id))) byId.set(String(n.id), n);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  })();

  const markNotificationsRead = async (id = null) => {
    try {
      if (id && onMarkNotificationRead) {
        await onMarkNotificationRead(id);
      } else if (!id && onMarkAllNotificationsRead) {
        await onMarkAllNotificationsRead();
      } else if (isSupabaseConfigured()) {
        await invokeEdgeFunction('creator-studio/notifications/read', {
          method: 'POST',
          body: id ? { id } : { markAll: true },
        });
      }
      setToast?.(id ? 'Notification marked as read.' : 'All notifications marked as read.');
      onRefreshNotifications?.();
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not update notifications.');
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      if (isSupabaseConfigured()) {
        await invokeEdgeFunction('creator-studio/profile', {
          method: 'PATCH',
          body: { ...profileForm, avatarUrl: profileForm.avatar },
        });
        triggerSheetsSync('creator_profile_updated');
      } else {
        const res = await fetch('/api/creator/profile', {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(profileForm),
        });
        if (!res.ok) throw new Error('Could not update creator profile.');
      }
      setToast?.('Creator profile updated.');
      loadWorkspace();
    } catch (err) {
      setToast?.(err.message || 'Could not update creator profile.');
    }
  };

  if (loading && !workspace) {
    return <div className="form-card" style={{ textAlign: 'center', padding: 34 }}>Loading your Verified Creator Workspace...</div>;
  }

  const creator = workspace?.creator || user.creatorProfile || {};
  const submissions = workspace?.submissions || [];
  const publishedSubs = submissions.filter((s) => ['Published', 'Approved'].includes(s.status));
  const pendingSubs = submissions.filter((s) => ['Submitted', 'Under Review', 'Changes Requested'].includes(s.status));
  const ov = analytics?.overview || { views: 0, uniqueVisitors: 0, returningVisitors: 0, clicks: 0, addToCarts: 0, purchases: 0, conversionRate: 0, revenue: 0, engagementTotal: 0, growth: { viewsPct: 0, visitorsPct: 0, revenuePct: 0 } };
  const comm = analytics?.commissions || { totalEarned: 0, pendingPayouts: 0, completedPayouts: 0, records: [] };
  const prodStats = analytics?.products || [];
  const userResponses = workspace?.userResponses || { reviews: [], messages: [], totalResponses: 0, avgRating: null };

  return (
    <div className="creator-workspace-root" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Creator Workspace Header */}
      <div
        className="form-card"
        style={{
          margin: 0,
          width: '100%',
          maxWidth: 'none',
          padding: '22px 26px',
          background: 'linear-gradient(135deg, #29201D 0%, #3E2C24 100%)',
          color: '#F8F5EF',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <img
            src={creator.avatar || '/products/image-10.jpg'}
            alt={creator.name}
            style={{ width: 54, height: 54, borderRadius: '50%', objectFit: 'cover', border: '2px solid #D9A76A' }}
          />
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 10.5, letterSpacing: 1.2, textTransform: 'uppercase', color: '#D9A76A', fontWeight: 700 }}>
                VERIFIED BLENDSY CREATOR
              </span>
              <span style={{ fontSize: 11, background: 'rgba(65,107,96,0.35)', color: '#A7E3C9', padding: '2px 8px', borderRadius: 99 }}>
                ✓ {creator.email}
              </span>
            </div>
            <h1 style={{ margin: '3px 0 2px', fontSize: 22, color: '#FFFDF9' }}>{creator.name} · {section}</h1>
            <div style={{ fontSize: 12.5, color: 'rgba(248,245,239,0.75)' }}>
              {creator.handle} · {creator.speciality || 'Artisan Spice Creator'}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary sm" onClick={startNewProduct}>
            <Plus size={14} /> Add Product
          </button>
          <button type="button" className="btn light sm" onClick={() => goSec('Creator Analytics')}>
            <BarChart3 size={14} /> Analytics
          </button>
        </div>
      </div>

      {/* SECTION 1: CREATOR DASHBOARD */}
      {section === 'Creator Dashboard' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="metric-grid">
            <div className="metric-card tone-cardamom">
              <span><Package size={13} /> Total Products</span>
              <b className="num-tabular">{submissions.length}</b>
              <small className="muted tiny">{publishedSubs.length} live · {pendingSubs.length} pending</small>
            </div>
            <div className="metric-card tone-juniper">
              <span><Eye size={13} /> Product Views</span>
              <b className="num-tabular">{ov.views}</b>
              <small className="muted tiny">Audience: {ov.uniqueVisitors} visitors ({ov.growth?.visitorsPct >= 0 ? '+' : ''}{ov.growth?.visitorsPct || 0}%)</small>
            </div>
            <div className="metric-card tone-saffron">
              <span><ShoppingCart size={13} /> Sales & Revenue</span>
              <b className="num-tabular">{money(ov.revenue)}</b>
              <small className="muted tiny">{ov.purchases} orders · {ov.engagementTotal} engagements</small>
            </div>
            <div className="metric-card tone-sumac">
              <span><Wallet size={13} /> Commissions</span>
              <b className="num-tabular">{money(comm.totalEarned)}</b>
              <small className="muted tiny">Pending payout: {money(comm.pendingPayouts)}</small>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18 }}>
            <div className="form-card" style={{ margin: 0, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}><Award size={15} style={{ verticalAlign: -2 }} /> Top-Performing Products</h3>
                <button type="button" className="text-link" onClick={() => goSec('Product Performance')}>View all</button>
              </div>
              {prodStats.length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>Submit and publish your first spice blend to start tracking product performance.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {prodStats.slice(0, 4).map((p) => (
                    <div key={p.productId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#faf6f0', borderRadius: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{p.name}</div>
                        <div className="muted tiny">{p.views} views · {p.sales} sold</div>
                      </div>
                      <strong>{money(p.revenue)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="form-card" style={{ margin: 0, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}><Activity size={15} style={{ verticalAlign: -2 }} /> Recent Creator Activities</h3>
                <button type="button" className="text-link" onClick={() => goSec('Product Submissions')}>Submissions ({pendingSubs.length} pending)</button>
              </div>
              {(workspace?.recentActivities || []).length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>No recent activity recorded yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {workspace.recentActivities.slice(0, 5).map((a) => (
                    <div key={a.id} style={{ fontSize: 12.5, paddingBottom: 7, borderBottom: '1px solid #f2ebe1', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span><strong>{a.product_name}</strong> → {a.to_status}</span>
                      <span className="muted tiny">{String(a.created_at || '').slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: ADD PRODUCT */}
      {section === 'Add Product' && (
        <div className="form-card" style={{ margin: 0, padding: 24 }}>
          <div style={{ marginBottom: 16 }}>
            <span className="eyebrow">{editingId ? `EDITING SUBMISSION #${editingId}` : 'NEW CREATOR PRODUCT'}</span>
            <h2 style={{ margin: '4px 0 0' }}>
              {editingStatus === 'Changes Requested' ? 'Update Requested Corrections & Resubmit' : editingId ? 'Edit Product Draft' : 'Submit a New Creator Product'}
            </h2>
          </div>

          <div className="form-grid">
            <Field label="Product Name *" placeholder="e.g. Royal Coorg Pepper Roast Masala" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
            <div className="field">
              <label>Category *</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <Field label="Suggested Price (₹) *" type="number" value={form.suggestedPrice} onChange={(v) => setForm({ ...form, suggestedPrice: v })} />
            <Field label="Packaging & Weight Variants" placeholder="100 g Glass Jar: 249, 250 g Pouch: 549" value={form.variantsText} onChange={(v) => setForm({ ...form, variantsText: v })} />

            <div className="field wide">
              <label>Product Description *</label>
              <textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe the aroma, roast profile, regional story, and culinary versatility..." />
            </div>

            <div className="field wide">
              <label>Ingredients (comma separated)</label>
              <input value={form.ingredients} onChange={(e) => setForm({ ...form, ingredients: e.target.value })} placeholder="Tellicherry Black Pepper, Coriander, Fennel, Curry Leaves, Green Cardamom" />
            </div>

            <div className="field">
              <label>Product Images</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <img src={form.images?.[0] || '/products/garam masala.png'} alt="Preview" style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover' }} />
                <label className="upload-btn">
                  <ImagePlus size={15} /> Upload Image
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleMediaUpload(e.target.files?.[0], 'image')} />
                </label>
              </div>
            </div>

            <div className="field">
              <label>Product Video (URL or MP4/WEBM)</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })} placeholder="/uploads/... or https://..." style={{ flex: 1 }} />
                <label className="upload-btn">
                  <Film size={15} /> Upload
                  <input type="file" accept="video/mp4,video/webm" style={{ display: 'none' }} onChange={(e) => handleMediaUpload(e.target.files?.[0], 'video')} />
                </label>
              </div>
            </div>

            <div className="field">
              <label>Product Benefits (one per line)</label>
              <textarea rows="2" value={form.benefits} onChange={(e) => setForm({ ...form, benefits: e.target.value })} placeholder="100% whole-spice stone milled&#10;Zero preservatives" />
            </div>

            <div className="field">
              <label>Recipe Suggestions (one per line)</label>
              <textarea rows="2" value={form.recipeSuggestions} onChange={(e) => setForm({ ...form, recipeSuggestions: e.target.value })} placeholder="Coorg Pepper Chicken&#10;Roasted Mushroom Fry" />
            </div>

            <div className="field wide">
              <label>Unique Selling Proposition (USP)</label>
              <input value={form.usp} onChange={(e) => setForm({ ...form, usp: e.target.value })} placeholder="Sun-dried Wayanad pepper berries roasted in cast-iron batches" />
            </div>

            <div className="field wide">
              <label>Additional Creator Notes</label>
              <textarea rows="2" value={form.creatorNotes} onChange={(e) => setForm({ ...form, creatorNotes: e.target.value })} placeholder="Sourcing notes or packaging details for Blendsy Admin..." />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <button type="button" className="btn light" disabled={saving} onClick={() => submitProduct(true)}>
              Save as Draft
            </button>
            <button type="button" className="btn primary" disabled={saving} onClick={() => submitProduct(false)}>
              <Send size={15} /> {editingStatus === 'Changes Requested' ? 'Save Corrections & Resubmit' : 'Submit for Approval'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION 3: MY PRODUCTS — Lists all added creator products with concise descriptions & status */}
      {section === 'My Products' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {submissions.length === 0 ? (
            <Empty
              title="No products added yet"
              desc="Add your spice blend from Add Product to list it here."
              action="Add New Product"
              onAction={startNewProduct}
            />
          ) : (
            submissions.map((s) => (
              <article key={s.id} className="form-card" style={{ margin: 0, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flex: 1, minWidth: 240 }}>
                    <img
                      src={s.images?.[0] || '/products/garam masala.png'}
                      alt={s.name}
                      style={{ width: 68, height: 68, borderRadius: 10, objectFit: 'cover', border: '1px solid #eadfd1' }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: 17 }}>{s.name}</h3>
                        <span className="pill-badge" style={statusBadgeStyle(s.status)}>
                          {['Approved', 'Published'].includes(s.status) ? `✓ ${s.status}` : s.status}
                        </span>
                      </div>
                      <div className="muted tiny" style={{ marginTop: 4 }}>
                        {s.category} · Suggested: <strong>{money(s.suggestedPrice)}</strong>
                        {s.approvedPrice != null && ` · Store Price: ${money(s.approvedPrice)}`}
                        {s.publishedProductId && ` · Live Catalogue #${s.publishedProductId}`}
                      </div>
                      <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                        {s.description || 'No description added yet.'}
                      </p>
                      {(s.usp || (s.ingredients || []).length > 0) && (
                        <div className="muted tiny" style={{ marginTop: 6 }}>
                          {s.usp ? <span><strong>USP:</strong> {s.usp}</span> : null}
                          {s.usp && (s.ingredients || []).length > 0 ? ' · ' : ''}
                          {(s.ingredients || []).length > 0 ? (
                            <span><strong>Key Ingredients:</strong> {s.ingredients.slice(0, 5).join(', ')}</span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn light sm" onClick={() => goSec('Product Submissions')}>
                      View Full Details
                    </button>
                    {['Draft', 'Changes Requested'].includes(s.status) && (
                      <button type="button" className="btn primary sm" onClick={() => startEditSubmission(s)}>
                        <Edit3 size={14} /> {s.status === 'Changes Requested' ? 'Fix & Resubmit' : 'Edit Draft'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* SECTION 4: PRODUCT SUBMISSIONS — Full product details, direct Submit to Admin, & live Admin Approval status */}
      {section === 'Product Submissions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {submissions.length === 0 ? (
            <Empty
              title="No product submissions yet"
              desc="Add a spice blend from Add Product, review full details here, and submit directly to Admin."
              action="Add New Product"
              onAction={startNewProduct}
            />
          ) : (
            submissions.map((s) => {
              const isApproved = ['Approved', 'Published'].includes(s.status);
              const canSubmit = ['Draft', 'Changes Requested'].includes(s.status);
              return (
                <article key={s.id} className="form-card" style={{ margin: 0, padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flex: 1, minWidth: 260 }}>
                      <img
                        src={s.images?.[0] || '/products/garam masala.png'}
                        alt={s.name}
                        style={{ width: 76, height: 76, borderRadius: 10, objectFit: 'cover', border: '1px solid #eadfd1' }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, fontSize: 18 }}>{s.name}</h3>
                          <span className="pill-badge" style={statusBadgeStyle(s.status)}>
                            {isApproved ? `✓ Approved (${s.status})` : s.status}
                          </span>
                        </div>
                        <div className="muted tiny" style={{ marginTop: 4 }}>
                          {s.category} · Suggested Price: <strong>{money(s.suggestedPrice)}</strong>
                          {s.approvedPrice != null && ` · Approved Store Price: ${money(s.approvedPrice)}`}
                          {s.publishedProductId && ` · Live Catalogue #${s.publishedProductId}`}
                        </div>
                        <p style={{ margin: '8px 0 0', fontSize: 13.5 }}>{s.description || 'No description provided.'}</p>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {canSubmit && (
                        <>
                          <button
                            type="button"
                            className="btn light sm"
                            disabled={saving}
                            onClick={() => startEditSubmission(s)}
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn primary sm"
                            disabled={saving}
                            onClick={() => submitExistingToAdmin(s)}
                          >
                            <Send size={14} /> {s.status === 'Changes Requested' ? 'Resubmit to Admin' : 'Submit to Admin'}
                          </button>
                        </>
                      )}
                      {s.status === 'Submitted' && (
                        <span className="muted tiny" style={{ fontWeight: 600 }}>
                          Sent to Admin · Awaiting Approval
                        </span>
                      )}
                      {isApproved && (
                        <span className="pill-badge" style={statusBadgeStyle('Published')}>
                          ✓ Admin Approved
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 12,
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: '1px solid #f0e6d8',
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Ingredients</div>
                      <div style={{ marginTop: 3 }}>
                        {(s.ingredients || []).length > 0 ? s.ingredients.join(', ') : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Packaging &amp; Variants</div>
                      <div style={{ marginTop: 3 }}>
                        {(s.variants || []).length > 0
                          ? s.variants.map((v) => `${v.pack || v.label || v.pack_label || 'Pack'}: ${money(v.price)}`).join(' · ')
                          : `Standard pack: ${money(s.suggestedPrice)}`}
                      </div>
                    </div>
                    <div>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Product Benefits</div>
                      <div style={{ marginTop: 3 }}>
                        {(s.benefits || []).length > 0 ? s.benefits.join(' · ') : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Recipe Suggestions</div>
                      <div style={{ marginTop: 3 }}>
                        {(s.recipeSuggestions || []).length > 0 ? s.recipeSuggestions.join(' · ') : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Unique Selling Proposition (USP)</div>
                      <div style={{ marginTop: 3 }}>{s.usp || '—'}</div>
                    </div>
                    <div>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Creator Notes</div>
                      <div style={{ marginTop: 3 }}>{s.creatorNotes || '—'}</div>
                    </div>
                  </div>

                  {(s.history || []).length > 0 && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #f2ebe1' }}>
                      <div className="muted tiny" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: 6 }}>
                        Submission &amp; Approval Timeline
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {s.history.map((h) => (
                          <div key={h.id} className="muted tiny" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span>
                              <strong>{h.to_status}</strong> ({h.actor_type}) {h.comment ? `— ${h.comment}` : ''}
                            </span>
                            <span>{String(h.created_at || '').slice(0, 10)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {s.adminFeedback && (
                    <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, background: '#fff7eb', border: '1px solid #f2d5a7', fontSize: 13, color: '#8a4b08', display: 'flex', gap: 8 }}>
                      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div><strong>Admin Feedback:</strong> {s.adminFeedback}</div>
                    </div>
                  )}
                  {s.rejectionReason && (
                    <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, background: '#fdeae6', border: '1px solid #f5c2b8', fontSize: 13, color: '#a62b1c' }}>
                      <strong>Rejection Reason:</strong> {s.rejectionReason}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* SECTION 5: PRODUCT PERFORMANCE — Product Reach & User Responses */}
      {section === 'Product Performance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="metric-grid">
            <div className="metric-card tone-juniper">
              <span><Eye size={13} /> Total Product Reach</span>
              <b className="num-tabular">{ov.views}</b>
              <small className="muted tiny">{ov.clicks} clicks · {ov.addToCarts} add-to-carts</small>
            </div>
            <div className="metric-card tone-saffron">
              <span><ShoppingCart size={13} /> Orders &amp; Revenue</span>
              <b className="num-tabular">{money(ov.revenue)}</b>
              <small className="muted tiny">{ov.purchases} orders · {ov.conversionRate}% conv. rate</small>
            </div>
            <div className="metric-card tone-cardamom">
              <span><Award size={13} /> User Responses</span>
              <b className="num-tabular">{userResponses.totalResponses}</b>
              <small className="muted tiny">
                {userResponses.reviews.length} reviews · {userResponses.messages.length} enquiries
              </small>
            </div>
            <div className="metric-card tone-sumac">
              <span><TrendingUp size={13} /> Avg. Customer Rating</span>
              <b className="num-tabular">{userResponses.avgRating ? `${userResponses.avgRating} / 5` : '—'}</b>
              <small className="muted tiny">Based on verified product reviews</small>
            </div>
          </div>

          <div className="form-card" style={{ margin: 0, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px' }}>Product-Level Reach, Conversions &amp; Revenue</h3>
            {prodStats.length === 0 ? (
              <p className="muted">Add a product to track reach, engagement, and conversions here.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #eadfd1', textAlign: 'left' }}>
                      <th style={{ padding: '8px 6px' }}>Product</th>
                      <th style={{ padding: '8px 6px' }}>Status</th>
                      <th style={{ padding: '8px 6px' }}>Views (Reach)</th>
                      <th style={{ padding: '8px 6px' }}>Clicks</th>
                      <th style={{ padding: '8px 6px' }}>Add to Cart</th>
                      <th style={{ padding: '8px 6px' }}>Sales</th>
                      <th style={{ padding: '8px 6px' }}>Revenue</th>
                      <th style={{ padding: '8px 6px' }}>Conv. Rate</th>
                      <th style={{ padding: '8px 6px' }}>Rating</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prodStats.map((p) => (
                      <tr key={p.productId} style={{ borderBottom: '1px solid #f3ece2' }}>
                        <td style={{ padding: '9px 6px', fontWeight: 600 }}>{p.name}</td>
                        <td style={{ padding: '9px 6px' }}>
                          <span className="pill-badge" style={statusBadgeStyle(p.status || 'Published')}>
                            {p.status || 'Published'}
                          </span>
                        </td>
                        <td style={{ padding: '9px 6px' }}>{p.views}</td>
                        <td style={{ padding: '9px 6px' }}>{p.clicks}</td>
                        <td style={{ padding: '9px 6px' }}>{p.addToCarts}</td>
                        <td style={{ padding: '9px 6px' }}>{p.sales}</td>
                        <td style={{ padding: '9px 6px', fontWeight: 600 }}>{money(p.revenue)}</td>
                        <td style={{ padding: '9px 6px' }}>{p.conversionRate}%</td>
                        <td style={{ padding: '9px 6px' }}>
                          {p.avgRating ? `${p.avgRating} ★ (${p.reviewCount})` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18 }}>
            <div className="form-card" style={{ margin: 0, padding: 20 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Customer Reviews &amp; Ratings</h3>
              {userResponses.reviews.length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>No customer reviews on your products yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {userResponses.reviews.map((r) => (
                    <div key={r.id} style={{ padding: '10px 12px', background: '#faf6f0', borderRadius: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>{r.productName}</strong>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#9c5a00' }}>{r.rating} ★</span>
                      </div>
                      <p style={{ margin: '4px 0', fontSize: 13 }}>{r.comment}</p>
                      <div className="muted tiny">By {r.reviewerName} · {String(r.createdAt || '').slice(0, 10)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="form-card" style={{ margin: 0, padding: 20 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Customer Messages &amp; Responses</h3>
              {userResponses.messages.length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>No customer messages or questions yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {userResponses.messages.map((m) => (
                    <div key={m.id} style={{ padding: '10px 12px', background: '#faf6f0', borderRadius: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>{m.senderName}</strong>
                        <span className="muted tiny">{String(m.createdAt || '').slice(0, 10)}</span>
                      </div>
                      <p style={{ margin: '4px 0 0', fontSize: 13 }}>{m.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: CREATOR ANALYTICS */}
      {section === 'Creator Analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div className="chips">
              {[
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: '90d', label: '90 Days' },
                { id: 'custom', label: 'Custom Range' },
              ].map((opt) => (
                <button key={opt.id} type="button" className={range === opt.id ? 'chip active' : 'chip'} onClick={() => setRange(opt.id)}>
                  {opt.label}
                </button>
              ))}
            </div>
            {range === 'custom' && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
                <span>to</span>
                <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
                <button type="button" className="btn primary sm" onClick={() => loadWorkspace('custom', customStart, customEnd)}>Apply</button>
              </div>
            )}
          </div>

          <div className="metric-grid">
            <div className="metric-card tone-cardamom"><span>Views</span><b>{ov.views}</b><small className="muted tiny">{ov.growth?.viewsPct >= 0 ? '+' : ''}{ov.growth?.viewsPct || 0}% vs prev</small></div>
            <div className="metric-card tone-juniper"><span>Unique Visitors</span><b>{ov.uniqueVisitors}</b><small className="muted tiny">{ov.returningVisitors} returning</small></div>
            <div className="metric-card tone-saffron"><span>Conversion Rate</span><b>{ov.conversionRate}%</b><small className="muted tiny">{ov.addToCarts} cart adds</small></div>
            <div className="metric-card tone-sumac"><span>Revenue</span><b>{money(ov.revenue)}</b><small className="muted tiny">{ov.purchases} orders</small></div>
          </div>

          <div className="form-card" style={{ margin: 0, padding: 20 }}>
            <h3 style={{ margin: '0 0 14px' }}><TrendingUp size={16} style={{ verticalAlign: -2 }} /> Conversion Funnel</h3>
            {(() => {
              const funnel = analytics?.funnel || [];
              const maxVal = Math.max(1, ...funnel.map((f) => f.count));
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {funnel.map((stage) => (
                    <div key={stage.stage}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                        <span>{stage.stage}</span>
                        <strong>{stage.count}</strong>
                      </div>
                      <div style={{ height: 10, borderRadius: 99, background: '#f2eae0', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.max(stage.count > 0 ? 6 : 0, Math.round((stage.count / maxVal) * 100))}%`, background: '#B64B35', borderRadius: 99 }} />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <div className="form-card" style={{ margin: 0, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px' }}><Lightbulb size={16} style={{ verticalAlign: -2 }} /> Actionable Insights</h3>
            {(analytics?.insights || []).map((ins, i) => (
              <div key={i} style={{ padding: '10px 14px', borderRadius: 10, background: '#faf6f0', border: '1px solid #eadfd1', marginBottom: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{ins.title}</div>
                <div style={{ fontSize: 12.5, color: '#5c4638', marginTop: 2 }}>{ins.detail}</div>
              </div>
            ))}
            {ov.views === 0 && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                <button type="button" className="btn primary sm" onClick={() => goSec('Add Product')}>
                  <Plus size={14} /> Submit your first blend
                </button>
                <button type="button" className="btn light sm" onClick={() => goSec('Creator Collections')}>
                  Curate a collection
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 7: CREATOR COLLECTIONS */}
      {section === 'Creator Collections' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form className="form-card" style={{ margin: 0, padding: 20 }} onSubmit={createCollection}>
            <h3 style={{ margin: '0 0 12px' }}><FolderKanban size={16} style={{ verticalAlign: -2 }} /> Create Curated Collection</h3>
            <div className="form-grid">
              <Field label="Collection Title *" placeholder="e.g. Monsoon Coastal Roasts" value={collForm.title} onChange={(v) => setCollForm({ ...collForm, title: v })} />
              <Field label="Short Description" placeholder="Curated blends for seafood & curries" value={collForm.description} onChange={(v) => setCollForm({ ...collForm, description: v })} />
            </div>
            <button type="submit" className="btn primary sm" style={{ marginTop: 12 }}><Plus size={14} /> Save Collection</button>
          </form>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
            {(workspace?.collections || []).map((c) => (
              <div key={c.id} className="form-card" style={{ margin: 0, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <strong>{c.title}</strong>
                  <button type="button" className="icon-btn" onClick={() => deleteCollection(c.id)}><Trash2 size={14} /></button>
                </div>
                <p className="muted tiny" style={{ margin: '6px 0 0' }}>{c.description || 'Curated creator spice collection'}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 8: CREATOR CAMPAIGNS */}
      {section === 'Creator Campaigns' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form className="form-card" style={{ margin: 0, padding: 20 }} onSubmit={createCampaign}>
            <h3 style={{ margin: '0 0 12px' }}><Megaphone size={16} style={{ verticalAlign: -2 }} /> Launch Creator Campaign</h3>
            <div className="form-grid">
              <Field label="Campaign Title *" placeholder="e.g. Festive Biryani Drop" value={campForm.title} onChange={(v) => setCampForm({ ...campForm, title: v })} />
              <Field label="Promo / Share Code" placeholder="CHEF10" value={campForm.discountCode} onChange={(v) => setCampForm({ ...campForm, discountCode: v })} />
              <Field label="Start Date" type="date" value={campForm.startsAt} onChange={(v) => setCampForm({ ...campForm, startsAt: v })} />
              <Field label="End Date" type="date" value={campForm.endsAt} onChange={(v) => setCampForm({ ...campForm, endsAt: v })} />
            </div>
            <button type="submit" className="btn primary sm" style={{ marginTop: 12 }}><Sparkles size={14} /> Create Campaign</button>
          </form>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
            {(workspace?.campaigns || []).map((cp) => (
              <div key={cp.id} className="form-card" style={{ margin: 0, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <strong>{cp.title}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="pill-badge" style={statusBadgeStyle(cp.status === 'Active' ? 'Published' : 'Draft')}>
                      {cp.status}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Delete campaign"
                      onClick={() => deleteCampaign(cp.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="muted tiny" style={{ marginTop: 6 }}>
                  {cp.campaign_type} {cp.discount_code ? `· Code: ${cp.discount_code}` : ''}
                </div>
                {(cp.starts_at || cp.ends_at) && (
                  <div className="muted tiny" style={{ marginTop: 4 }}>
                    {cp.starts_at ? String(cp.starts_at).slice(0, 10) : 'Now'} → {cp.ends_at ? String(cp.ends_at).slice(0, 10) : 'Ongoing'}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                  <span className="muted tiny">{cp.clicks || 0} clicks · {cp.conversions || 0} conversions</span>
                  <button
                    type="button"
                    className="btn light sm"
                    onClick={() => toggleCampaignStatus(cp)}
                  >
                    {cp.status === 'Active' ? 'Pause' : 'Resume'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 9: EARNINGS AND COMMISSIONS */}
      {section === 'Earnings and Commissions' && (() => {
        const ratePct = Number(comm.commissionRate ?? creator.commission_rate ?? 10);
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="metric-grid">
              <div className="metric-card tone-cardamom"><span>Total Commission Earned</span><b>{money(comm.totalEarned)}</b></div>
              <div className="metric-card tone-saffron"><span>Pending Payouts</span><b>{money(comm.pendingPayouts)}</b></div>
              <div className="metric-card tone-juniper"><span>Completed Payouts</span><b>{money(comm.completedPayouts)}</b></div>
              <div className="metric-card tone-sumac"><span>Commission Rate</span><b>{ratePct}%</b></div>
            </div>
            <div className="form-card" style={{ margin: 0, padding: 20 }}>
              <h3 style={{ margin: '0 0 12px' }}>Commission Ledger</h3>
              {comm.records.length === 0 ? (
                <p className="muted">No commission entries yet. Commissions accrue automatically whenever customers order your published blends.</p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #eadfd1', textAlign: 'left' }}>
                        <th style={{ padding: 8 }}>Order</th>
                        <th style={{ padding: 8 }}>Product</th>
                        <th style={{ padding: 8 }}>Gross Sale</th>
                        <th style={{ padding: 8 }}>Commission ({ratePct}%)</th>
                        <th style={{ padding: 8 }}>Payout Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comm.records.map((r) => (
                        <tr key={r.id} style={{ borderBottom: '1px solid #f3ece2' }}>
                          <td style={{ padding: 8 }}><code>{r.order_id}</code></td>
                          <td style={{ padding: 8 }}>{r.product_name}</td>
                          <td style={{ padding: 8 }}>{money(r.gross_amount)}</td>
                          <td style={{ padding: 8, fontWeight: 700 }}>{money(r.commission_amount)}</td>
                          <td style={{ padding: 8 }}>
                            <span
                              className="pill-badge"
                              style={statusBadgeStyle(r.payout_status === 'Paid' ? 'Published' : 'Submitted')}
                            >
                              {r.payout_status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* SECTION 10: CREATOR NOTIFICATIONS */}
      {section === 'Creator Notifications' && (() => {
        const unreadCount = mergedNotifications.filter((n) => !n.is_read).length;
        const readCount = mergedNotifications.length - unreadCount;
        const visibleNotifs =
          notifFilter === 'unread'
            ? mergedNotifications.filter((n) => !n.is_read)
            : notifFilter === 'read'
              ? mergedNotifications.filter((n) => Boolean(n.is_read))
              : mergedNotifications;
        return (
          <div className="form-card" style={{ margin: 0, padding: 20 }} data-testid="creator-notifications-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>
                <Bell size={16} style={{ verticalAlign: -2 }} /> Creator Notifications ({mergedNotifications.length})
              </h3>
              {unreadCount > 0 && (
                <button type="button" className="btn light sm" onClick={() => markNotificationsRead()}>
                  Mark all read
                </button>
              )}
            </div>

            <div className="chips" style={{ marginTop: 0, marginBottom: 14 }}>
              <button
                type="button"
                className={notifFilter === 'all' ? 'chip active' : 'chip'}
                onClick={() => setNotifFilter('all')}
              >
                All ({mergedNotifications.length})
              </button>
              <button
                type="button"
                className={notifFilter === 'unread' ? 'chip active' : 'chip'}
                onClick={() => setNotifFilter('unread')}
              >
                Unread ({unreadCount})
              </button>
              <button
                type="button"
                className={notifFilter === 'read' ? 'chip active' : 'chip'}
                onClick={() => setNotifFilter('read')}
              >
                Read ({readCount})
              </button>
            </div>

            {visibleNotifs.length === 0 ? (
              <p className="muted">
                {notifFilter === 'unread'
                  ? 'You are all caught up — no unread creator alerts.'
                  : 'No notifications yet. Product approvals, customer messages, bills, and support replies will appear here.'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="creator-notifications-list">
                {visibleNotifs.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: n.is_read ? '#faf6f0' : '#fff7eb',
                      border: `1px solid ${n.is_read ? '#eadfd1' : '#f2d5a7'}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>{n.title}</span>
                        {!n.is_read && <span className="pill-badge" style={statusBadgeStyle('Submitted')}>New</span>}
                      </div>
                      <div className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>
                        {n.description || n.message || ''}
                      </div>
                      {n.created_at && (
                        <div className="muted tiny" style={{ marginTop: 4 }}>
                          {new Date(n.created_at).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      )}
                    </div>
                    {!n.is_read && (
                      <button type="button" className="text-link" onClick={() => markNotificationsRead(n.id)}>
                        Mark read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* SECTION 11: CREATOR PROFILE AND SETTINGS */}
      {section === 'Creator Profile and Settings' && (
        <form className="form-card" style={{ margin: 0, padding: 22 }} onSubmit={saveProfile}>
          <h3 style={{ margin: '0 0 14px' }}><Settings size={16} style={{ verticalAlign: -2 }} /> Creator Profile & Verified Identity</h3>
          <div className="form-grid">
            <Field label="Display Name" value={profileForm.name} onChange={(v) => setProfileForm({ ...profileForm, name: v })} />
            <Field label="Spice Speciality" value={profileForm.speciality} onChange={(v) => setProfileForm({ ...profileForm, speciality: v })} />
            <div className="field">
              <Field
                label="Verified Mobile Number"
                type="tel"
                placeholder="10-digit Indian mobile number"
                value={profileForm.phone ?? user?.phone ?? ''}
                onChange={(v) => {
                  const digits = String(v || '').replace(/\D/g, '').slice(0, 10);
                  setProfileForm({ ...profileForm, phone: digits, phoneVerified: false });
                }}
              />
              <MobileOtpVerifier
                phone={profileForm.phone ?? user?.phone ?? ''}
                verifiedPhone={profileForm.verifiedPhone || (user?.phoneVerified ? user?.phone : '')}
                isVerified={Boolean(profileForm.phoneVerified || user?.phoneVerified)}
                persistToProfile
                compact
                setToast={setToast}
                onVerified={(cleanPhone) => {
                  setProfileForm((prev) => ({ ...prev, phone: cleanPhone, verifiedPhone: cleanPhone, phoneVerified: true }));
                }}
              />
            </div>
            <Field label="Location" value={profileForm.location} onChange={(v) => setProfileForm({ ...profileForm, location: v })} />
            <Field label="Social Links" value={profileForm.socialLinks} onChange={(v) => setProfileForm({ ...profileForm, socialLinks: v })} />
            <div className="field wide">
              <label>Creator Bio</label>
              <textarea rows="3" value={profileForm.bio} onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })} />
            </div>
            <div className="field wide">
              <label>Profile Avatar</label>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <img src={profileForm.avatar || '/products/image-10.jpg'} alt="Avatar" style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }} />
                <label className="upload-btn">
                  <ImagePlus size={15} /> Upload Avatar
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleMediaUpload(e.target.files?.[0], 'avatar')} />
                </label>
              </div>
            </div>
          </div>
          <button type="submit" className="btn primary" style={{ marginTop: 14 }}>Save Creator Profile</button>
        </form>
      )}
    </div>
  );
}
