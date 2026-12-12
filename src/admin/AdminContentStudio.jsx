import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart2,
  Calendar,
  CheckCircle2,
  Eye,
  Flame,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Monitor,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { adminFetch, fmtDate, inr, uploadAdminFile } from './adminApi';

const PLACEMENTS = [
  { id: 'd2c_hero', portal: 'D2C', label: 'D2C Homepage Hero Banner' },
  { id: 'd2c_trending', portal: 'D2C', label: 'D2C Trending Product Banner' },
  { id: 'd2c_promo_strip', portal: 'D2C', label: 'D2C Promotional Banner' },
  { id: 'd2c_category', portal: 'D2C', label: 'D2C Category Banner' },
  { id: 'd2c_editorial', portal: 'D2C', label: 'D2C Editorial Banner' },
  { id: 'd2c_campaign', portal: 'D2C', label: 'D2C Campaign Banner' },
  { id: 'b2b_hero', portal: 'B2B', label: 'B2B Business Homepage Banner' },
  { id: 'b2b_promo', portal: 'B2B', label: 'B2B Wholesale Promotional Banner' },
  { id: 'b2b_campaign', portal: 'B2B', label: 'B2B Business Campaign Banner' },
  { id: 'b2b_category', portal: 'B2B', label: 'B2B Category & Product Banner' },
  { id: 'shared_announcement', portal: 'SHARED', label: 'Shared Announcement Bar' },
];

const CTA_DESTINATIONS = [
  'Explore',
  'Blend Lab',
  'My Pantry',
  'Recipes',
  'Blend Creators',
  'Wholesale catalogue',
  'Bulk orders',
  'Request a quote',
  'Private label',
];

const COLLECTION_TYPES = [
  { id: 'trending_week', label: 'Trending This Week', defaultPortal: 'D2C' },
  { id: 'best_sellers', label: 'Best Sellers (Curated)', defaultPortal: 'D2C' },
  { id: 'new_arrivals', label: 'New Arrivals', defaultPortal: 'D2C' },
  { id: 'featured', label: 'Featured Products', defaultPortal: 'D2C' },
  { id: 'seasonal', label: 'Seasonal Picks', defaultPortal: 'D2C' },
  { id: 'recommended', label: 'Recommended for You', defaultPortal: 'D2C' },
  { id: 'd2c_favourites', label: 'D2C Customer Favourites', defaultPortal: 'D2C' },
  { id: 'b2b_essentials', label: 'B2B Wholesale Essentials', defaultPortal: 'B2B' },
];

const STATUS_TONE = {
  live: 'green',
  scheduled: 'amber',
  draft: '',
  paused: 'red',
  expired: 'red',
};

function BannerLivePreview({ banner, device, setDevice }) {
  const isMobile = device === 'mobile';
  const isTablet = device === 'tablet';
  const isB2B = banner.portal === 'B2B';
  const imgSrc = isMobile ? (banner.mobileImage || banner.desktopImage) : (banner.desktopImage || banner.mobileImage);
  const videoSrc = banner.videoUrl || '';
  const bg = banner.bgColor || '#29201D';
  const isLightBg = bg.toLowerCase() === '#f8f5ef' || bg.toLowerCase() === '#ffffff';
  const fg = isLightBg ? '#29201D' : '#FFFFFF';
  const placeLabel = PLACEMENTS.find((p) => p.id === banner.placement)?.label || banner.placement;

  return (
    <div className="cs-preview-box" data-testid="banner-live-preview">
      <div className="cs-preview-bar">
        <span className="cs-preview-badge">
          <Eye size={13} /> Live {banner.portal} Website Preview · {placeLabel}
        </span>
        <div className="adm-seg-group" role="group" aria-label="Device preview">
          {[
            ['desktop', 'Desktop', Monitor],
            ['tablet', 'Tablet', Tablet],
            ['mobile', 'Mobile', Smartphone],
          ].map(([id, lbl, Icon]) => (
            <button
              key={id}
              type="button"
              data-testid={`preview-${id}`}
              className={device === id ? 'active' : ''}
              onClick={() => setDevice(id)}
            >
              <Icon size={12} /> {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className={`cs-device-frame ${isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop'}`}>
        <div className="cs-mock-chrome">
          <b>BLENDSY {isB2B ? 'FOR BUSINESS' : 'STOREFRONT'}</b>
          <span>{isB2B ? 'Wholesale · Bulk Orders · RFQs' : 'Explore · Blend Lab · My Pantry'}</span>
        </div>

        {banner.placement === 'shared_announcement' ? (
          <div className="cs-mock-announce" style={{ background: bg, color: fg, textAlign: banner.textAlign || 'center' }}>
            <span>{banner.title || 'Announcement headline appears here'}</span>
            {banner.ctaText && <u>{banner.ctaText} →</u>}
          </div>
        ) : (
          <div
            className={`cs-mock-banner align-${banner.textAlign || 'left'}`}
            style={{
              background: bg,
              color: fg,
              flexDirection: isMobile ? 'column' : 'row',
              padding: isMobile ? 16 : isTablet ? 20 : 24,
            }}
          >
            <div className="cs-mock-banner-copy">
              <span className="cs-mock-eyebrow">
                {placeLabel.toUpperCase()}
              </span>
              <h3 style={{ fontSize: isMobile ? 18 : isTablet ? 21 : 24 }}>
                {banner.title || 'A world of flavour, blended your way.'}
              </h3>
              <p>{banner.subtitle || 'Preview actual uploaded artwork and copy before publishing to customers.'}</p>
              {banner.ctaText && (
                <span className="cs-mock-cta" style={{ background: isLightBg ? '#B64B35' : '#FFFFFF', color: isLightBg ? '#FFFFFF' : '#29201D' }}>
                  {banner.ctaText}
                </span>
              )}
            </div>
            {(videoSrc || imgSrc) && (
              <div className="cs-mock-banner-art" style={isMobile ? { width: '100%', maxHeight: 160 } : undefined}>
                {videoSrc ? (
                  <video src={videoSrc} muted loop autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 }} />
                ) : (
                  <img
                    src={imgSrc}
                    alt={banner.altText || banner.title || 'Banner preview'}
                    style={{ objectPosition: banner.imagePosition || 'center' }}
                  />
                )}
              </div>
            )}
          </div>
        )}

        <div className="cs-mock-shelf-hint">
          <span>{isB2B ? 'Live B2B Wholesale Catalogue & Bulk Pricing below' : 'Live D2C Product Shelves & Editorial Lookbook below'}</span>
        </div>
      </div>
    </div>
  );
}

export function AdminContentStudio({ setToast, promoteProduct = null, onConsumePromote }) {
  const [tab, setTab] = useState('banners');
  const [banners, setBanners] = useState([]);
  const [collections, setCollections] = useState([]);
  const [calendarItems, setCalendarItems] = useState([]);
  const [performance, setPerformance] = useState([]);
  const [media, setMedia] = useState([]);
  const [products, setProducts] = useState([]);
  const [portalFilter, setPortalFilter] = useState('ALL');

  // Banner drawer state
  const [editingBanner, setEditingBanner] = useState(null);
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [uploadingField, setUploadingField] = useState('');
  const [mediaPickerField, setMediaPickerField] = useState('');
  const [draggingZone, setDraggingZone] = useState(false);
  const [assetDimensions, setAssetDimensions] = useState('');
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  // Collection editor state
  const [editingColl, setEditingColl] = useState(null);
  const [prodSearch, setProdSearch] = useState('');
  const [dragIdx, setDragIdx] = useState(null);

  const loadAll = async () => {
    try {
      const [bRes, cRes, calRes, aRes, mRes, pRes] = await Promise.all([
        adminFetch('/api/admin/content/banners'),
        adminFetch('/api/admin/content/collections'),
        adminFetch('/api/admin/content/calendar'),
        adminFetch('/api/admin/analytics/full?range=30d&channel=ALL'),
        adminFetch('/api/admin/content/media'),
        adminFetch('/api/admin/products'),
      ]);
      setBanners(bRes.banners || []);
      setCollections(cRes.collections || []);
      setCalendarItems(calRes.items || []);
      setPerformance(aRes.campaigns || []);
      setMedia(mRes.media || []);
      setProducts(pRes.products || []);
    } catch (err) {
      setToast(err.message);
    }
  };

  useEffect(() => { loadAll(); }, []);

  // Handoff from Analytics "Promote in Content Studio"
  useEffect(() => {
    if (!promoteProduct || collections.length === 0) return;
    setTab('merchandising');
    const target = collections.find((c) => c.collection_type === 'trending_week') || collections[0];
    if (target) {
      const exists = (target.items || []).some((it) => Number(it.productId) === Number(promoteProduct.productId));
      const nextItems = exists
        ? target.items
        : [
            ...(target.items || []),
            { productId: Number(promoteProduct.productId), order: (target.items || []).length, label: 'Promoted', promoImage: '' },
          ];
      setEditingColl({
        id: target.id,
        title: target.title,
        collectionType: target.collection_type,
        portal: target.portal,
        subtitle: target.subtitle || '',
        status: target.status,
        priority: target.priority,
        startsAt: target.starts_at || '',
        endsAt: target.ends_at || '',
        items: nextItems,
      });
      setToast(`Added "${promoteProduct.name}" into "${target.title}" draft. Review & publish when ready.`);
    }
    onConsumePromote?.();
  }, [promoteProduct, collections]);

  const productById = useMemo(() => new Map(products.map((p) => [Number(p.id), p])), [products]);

  const openNewBanner = (portal = 'D2C', placement = 'd2c_hero') => {
    setPreviewDevice('desktop');
    setAssetDimensions('');
    setConfirmPublishOpen(false);
    setEditingBanner({
      isNew: true,
      portal,
      placement,
      title: '',
      subtitle: '',
      ctaText: 'Explore Now',
      ctaTarget: portal === 'B2B' ? 'Wholesale catalogue' : 'Explore',
      desktopImage: '/products/garam masala.png',
      mobileImage: '',
      videoUrl: '',
      deviceTarget: 'all',
      bgColor: '#29201D',
      textAlign: 'left',
      imagePosition: 'center',
      altText: '',
      status: 'draft',
      priority: 1,
      startsAt: new Date().toISOString().slice(0, 10),
      endsAt: '2027-12-31',
      versions: [],
    });
  };

  const openEditBanner = (b) => {
    setPreviewDevice('desktop');
    setAssetDimensions('');
    setConfirmPublishOpen(false);
    setEditingBanner({
      isNew: false,
      id: b.id,
      portal: b.portal,
      placement: b.placement,
      title: b.title,
      subtitle: b.subtitle || '',
      ctaText: b.cta_text || '',
      ctaTarget: b.cta_target || 'Explore',
      desktopImage: b.desktop_image || '',
      mobileImage: b.mobile_image || '',
      videoUrl: b.video_url || '',
      deviceTarget: b.device_target || 'all',
      bgColor: b.bg_color || '#29201D',
      textAlign: b.text_align || 'left',
      imagePosition: b.image_position || 'center',
      altText: b.alt_text || '',
      status: b.status,
      priority: b.priority,
      startsAt: b.starts_at || '',
      endsAt: b.ends_at || '',
      updatedBy: b.updated_by || '',
      updatedAt: b.updated_at || '',
      publishedAt: b.published_at || '',
      versions: b.versions || [],
    });
  };

  const processBannerFile = async (file, field = 'desktopImage') => {
    if (!file) return;
    const validTypes = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'];
    if (!validTypes.includes(file.type)) {
      setToast('Unsupported file type. Please upload PNG, JPG, WEBP, MP4, or WEBM.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setToast('File exceeds 12 MB upload limit.');
      return;
    }
    if (file.type.startsWith('image/')) {
      const objUrl = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        setAssetDimensions(`${img.naturalWidth} × ${img.naturalHeight} px (${Math.round(file.size / 1024)} KB)`);
        URL.revokeObjectURL(objUrl);
      };
      img.src = objUrl;
    } else {
      setAssetDimensions(`Video (${Math.round(file.size / 1024)} KB)`);
    }

    setUploadingField(field);
    try {
      const up = await uploadAdminFile(file, { bucket: 'product-images', folder: 'banners' });
      if (field === 'library') {
        setToast(`Uploaded "${file.name}" to Global Content Library.`);
        await loadAll();
      } else if (file.type.startsWith('video/')) {
        setEditingBanner((prev) => ({ ...prev, videoUrl: up.url }));
        setToast('Replacement banner video uploaded — preview ready.');
      } else {
        setEditingBanner((prev) => ({
          ...prev,
          [field]: up.url,
          videoUrl: field === 'desktopImage' ? '' : prev.videoUrl,
        }));
        setToast(`Uploaded ${field === 'mobileImage' ? 'mobile' : 'replacement'} banner image — preview ready.`);
      }
    } catch (err) {
      setToast(err.message);
    } finally {
      setUploadingField('');
    }
  };

  const handleUploadImage = (e, field) => processBannerFile(e.target.files?.[0], field);

  const restoreBannerVersion = async (bannerId, versionId = null) => {
    try {
      const res = await adminFetch(`/api/admin/content/banners/${bannerId}/restore`, {
        method: 'POST',
        body: { versionId, publishRestored: true },
      });
      setToast(`Restored banner from version #${res.restoredFromVersion} and refreshed storefront.`);
      setEditingBanner(null);
      await loadAll();
    } catch (err) {
      setToast(err.message);
    }
  };

  const saveBanner = async (overrideStatus = null, allowOverlap = false) => {
    const payload = { ...editingBanner, status: overrideStatus || editingBanner.status, allowOverlap };
    if (!payload.title.trim()) {
      setToast('Banner heading is required.');
      return;
    }
    try {
      if (payload.isNew) {
        await adminFetch('/api/admin/content/banners', { method: 'POST', body: payload });
      } else {
        await adminFetch(`/api/admin/content/banners/${payload.id}`, { method: 'PATCH', body: payload });
      }
      setToast(
        payload.status === 'live'
          ? `Published "${payload.title}" live to ${payload.portal} storefront.`
          : `Saved "${payload.title}" (${payload.status}).`
      );
      setEditingBanner(null);
      await loadAll();
    } catch (err) {
      if (err.message.includes('already has an active/scheduled banner') && !allowOverlap) {
        if (window.confirm(`${err.message}\n\nPublish anyway with overlap enabled?`)) {
          return saveBanner(overrideStatus, true);
        }
      } else {
        setToast(err.message);
      }
    }
  };

  const deleteBanner = async (b) => {
    if (!window.confirm(`Delete banner "${b.title}"?`)) return;
    await adminFetch(`/api/admin/content/banners/${b.id}`, { method: 'DELETE' });
    setToast(`Deleted banner "${b.title}".`);
    await loadAll();
  };

  const openNewCollection = () => {
    setEditingColl({
      isNew: true,
      title: 'Trending This Week',
      collectionType: 'trending_week',
      portal: 'D2C',
      subtitle: 'Curated weekly spice favourites.',
      status: 'draft',
      priority: 1,
      startsAt: new Date().toISOString().slice(0, 10),
      endsAt: '2027-12-31',
      items: [],
    });
  };

  const openEditCollection = (c) => {
    setEditingColl({
      isNew: false,
      id: c.id,
      title: c.title,
      collectionType: c.collection_type,
      portal: c.portal,
      subtitle: c.subtitle || '',
      status: c.status,
      priority: c.priority,
      startsAt: c.starts_at || '',
      endsAt: c.ends_at || '',
      items: Array.isArray(c.items) ? [...c.items].sort((a, b) => (a.order || 0) - (b.order || 0)) : [],
    });
  };

  const addProductToCollection = (p) => {
    setEditingColl((prev) => {
      if (prev.items.some((i) => Number(i.productId) === Number(p.id))) return prev;
      return {
        ...prev,
        items: [...prev.items, { productId: Number(p.id), order: prev.items.length, label: '', promoImage: '' }],
      };
    });
  };

  const moveItem = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= editingColl.items.length) return;
    setEditingColl((prev) => {
      const next = [...prev.items];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, items: next.map((it, idx) => ({ ...it, order: idx })) };
    });
  };

  const saveCollection = async (overrideStatus = null) => {
    const payload = {
      ...editingColl,
      status: overrideStatus || editingColl.status,
      items: editingColl.items.map((it, idx) => ({ ...it, order: idx })),
    };
    if (!payload.title.trim()) {
      setToast('Collection title is required.');
      return;
    }
    try {
      if (payload.isNew) {
        await adminFetch('/api/admin/content/collections', { method: 'POST', body: payload });
      } else {
        await adminFetch(`/api/admin/content/collections/${payload.id}`, { method: 'PATCH', body: payload });
      }
      setToast(
        payload.status === 'live'
          ? `Published "${payload.title}" live to ${payload.portal} storefront.`
          : `Saved collection "${payload.title}" (${payload.status}).`
      );
      setEditingColl(null);
      await loadAll();
    } catch (err) {
      setToast(err.message);
    }
  };

  const visibleBanners = banners.filter((b) => portalFilter === 'ALL' || b.portal === portalFilter);
  const filteredCatalog = products.filter((p) =>
    `${p.name} ${p.sku} ${p.kind}`.toLowerCase().includes(prodSearch.toLowerCase())
  );

  return (
    <div className="adm-dashboard">
      <div className="adm-intro-bar">
        <div>
          <span className="adm-eyebrow">MERCHANDISING &amp; VISUAL CONTROL</span>
          <h1>Content Studio</h1>
          <p>Control D2C &amp; B2B banners, weekly trending products, publishing schedules, and live storefront previews.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="admin-btn primary" onClick={() => openNewBanner('D2C', 'd2c_hero')}>
            <Plus size={14} /> New Banner
          </button>
          <button type="button" className="admin-btn" onClick={() => { setTab('merchandising'); openNewCollection(); }}>
            <Flame size={14} /> New Weekly Collection
          </button>
        </div>
      </div>

      {/* Studio Sub-Navigation */}
      <div className="cs-tabs">
        {[
          ['banners', 'Banner Manager', Layers, banners.length],
          ['merchandising', 'Weekly Trending & Collections', Flame, collections.length],
          ['calendar', 'Publishing Calendar', Calendar, calendarItems.length],
          ['performance', 'Campaign Performance', BarChart2, performance.length],
        ].map(([id, label, Icon, count]) => (
          <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            <Icon size={14} /> {label} <span>{count}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: BANNER MANAGER */}
      {tab === 'banners' && (
        <div className="adm-card">
          <div className="adm-card-head">
            <div>
              <span className="adm-eyebrow">D2C, B2B &amp; SHARED PLACEMENTS</span>
              <h2>Storefront Banners</h2>
            </div>
            <div className="adm-seg-group">
              {['ALL', 'D2C', 'B2B', 'SHARED'].map((p) => (
                <button key={p} type="button" className={portalFilter === p ? 'active' : ''} onClick={() => setPortalFilter(p)}>
                  {p === 'ALL' ? 'All Portals' : p}
                </button>
              ))}
            </div>
          </div>

          <div className="cs-banner-grid">
            {visibleBanners.map((b) => (
              <article key={b.id} className="cs-banner-card">
                <div className="cs-banner-thumb" style={{ background: b.bg_color || '#29201D' }}>
                  {b.video_url ? (
                    <video src={b.video_url} muted loop playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : b.desktop_image ? (
                    <img src={b.desktop_image} alt={b.alt_text || b.title} style={{ objectPosition: b.image_position || 'center' }} />
                  ) : (
                    <div className="cs-thumb-text">{b.title}</div>
                  )}
                  <span className={`admin-pill ${STATUS_TONE[b.status] || ''}`} style={{ position: 'absolute', top: 10, left: 10 }}>
                    {b.status}
                  </span>
                  <span className="admin-pill" style={{ position: 'absolute', top: 10, right: 10, background: 'rgba(255,255,255,0.92)' }}>
                    {b.portal} · {b.device_target === 'desktop' ? 'Desktop' : b.device_target === 'mobile' ? 'Mobile' : 'Desktop + Mobile'}
                  </span>
                </div>
                <div className="cs-banner-body">
                  <small>{PLACEMENTS.find((p) => p.id === b.placement)?.label || b.placement}</small>
                  <b>{b.title}</b>
                  <p>{b.subtitle || 'No subtitle set.'}</p>
                  <div className="cs-banner-meta">
                    <span>Modified {b.updated_at ? fmtDate(b.updated_at) : '—'}</span>
                    <span>By {b.updated_by || 'system'}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                    <button type="button" className="admin-btn sm primary" onClick={() => openEditBanner(b)}>
                      <Upload size={13} /> Change Banner
                    </button>
                    {b.versions?.length > 0 && (
                      <button
                        type="button"
                        className="admin-btn sm"
                        title="Restore previous published banner"
                        onClick={() => restoreBannerVersion(b.id)}
                      >
                        <RotateCcw size={13} /> Restore Previous
                      </button>
                    )}
                    <button
                      type="button"
                      className="admin-btn sm"
                      onClick={async () => {
                        const next = b.status === 'live' ? 'paused' : 'live';
                        await adminFetch(`/api/admin/content/banners/${b.id}`, { method: 'PATCH', body: { status: next } });
                        setToast(`Banner "${b.title}" is now ${next}.`);
                        await loadAll();
                      }}
                    >
                      {b.status === 'live' ? <><PauseCircle size={13} /> Unpublish</> : <><CheckCircle2 size={13} /> Go Live</>}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: WEEKLY TRENDING & MERCHANDISING */}
      {tab === 'merchandising' && (
        <div className="adm-card">
          <div className="adm-card-head">
            <div>
              <span className="adm-eyebrow">CURATED MERCHANDISING (SEPARATE FROM AUTOMATED SALES RANKINGS)</span>
              <h2>Weekly Trending &amp; Featured Collections</h2>
            </div>
            <button type="button" className="admin-btn sm primary" onClick={openNewCollection}>
              <Plus size={13} /> Create Collection
            </button>
          </div>

          <div className="cs-coll-grid">
            {collections.map((c) => (
              <div key={c.id} className="cs-coll-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="admin-pill">{c.portal}</span>
                  <span className={`admin-pill ${STATUS_TONE[c.status] || ''}`}>{c.status}</span>
                </div>
                <h3>{c.title}</h3>
                <p>{c.subtitle || COLLECTION_TYPES.find((t) => t.id === c.collection_type)?.label}</p>
                <div className="cs-coll-thumbs">
                  {(c.items || []).slice(0, 5).map((it) => {
                    const p = productById.get(Number(it.productId));
                    if (!p) return null;
                    return (
                      <div key={it.productId} className="cs-coll-chip" title={p.name}>
                        <img src={it.promoImage || p.image} alt={p.name} />
                        <span>{p.name}</span>
                        {it.label && <em>{it.label}</em>}
                      </div>
                    );
                  })}
                </div>
                <div className="cs-banner-meta">
                  <span>{(c.items || []).length} products</span>
                  <span>{c.starts_at ? `${c.starts_at.slice(0, 10)} → ${c.ends_at?.slice(0, 10) || '∞'}` : 'No schedule'}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button type="button" className="admin-btn sm primary" onClick={() => openEditCollection(c)}>
                    <Sparkles size={13} /> Manage &amp; Reorder
                  </button>
                  <button
                    type="button"
                    className="admin-btn sm"
                    onClick={async () => {
                      const next = c.status === 'live' ? 'paused' : 'live';
                      await adminFetch(`/api/admin/content/collections/${c.id}`, { method: 'PATCH', body: { status: next } });
                      setToast(`Collection "${c.title}" is now ${next}.`);
                      await loadAll();
                    }}
                  >
                    {c.status === 'live' ? 'Pause' : 'Publish Live'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: PUBLISHING CALENDAR */}
      {tab === 'calendar' && (
        <div className="adm-card">
          <div className="adm-card-head">
            <div>
              <span className="adm-eyebrow">CONTENT SCHEDULE &amp; CONFLICT MONITOR</span>
              <h2>Weekly Publishing Calendar</h2>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>Type</th><th>Title</th><th>Portal</th><th>Placement</th><th>Schedule Window</th><th>Priority</th><th>Status</th></tr>
              </thead>
              <tbody>
                {calendarItems.map((it, idx) => (
                  <tr key={`${it.kind}-${it.id}-${idx}`}>
                    <td><span className="admin-pill">{it.kind}</span></td>
                    <td><b>{it.title}</b></td>
                    <td>{it.portal}</td>
                    <td>{it.placement}</td>
                    <td style={{ fontSize: 12 }}>{it.starts_at ? `${it.starts_at.slice(0, 10)} → ${it.ends_at?.slice(0, 10) || 'Ongoing'}` : 'Always active'}</td>
                    <td>#{it.priority}</td>
                    <td><span className={`admin-pill ${STATUS_TONE[it.status] || ''}`}>{it.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CAMPAIGN PERFORMANCE */}
      {tab === 'performance' && (
        <div className="adm-card">
          <div className="adm-card-head">
            <div>
              <span className="adm-eyebrow">REAL TRACKED STOREFRONT EVENTS</span>
              <h2>Banner &amp; Merchandising Performance (D2C vs B2B)</h2>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>Campaign</th><th>Type</th><th>Portal</th><th>Status</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>Add to Cart</th><th>Purchases</th><th>Revenue</th></tr>
              </thead>
              <tbody>
                {performance.map((c) => (
                  <tr key={`${c.entityType}-${c.id}`}>
                    <td><b>{c.title}</b></td>
                    <td>{c.entityType}</td>
                    <td><span className="admin-pill">{c.portal}</span></td>
                    <td><span className={`admin-pill ${STATUS_TONE[c.status] || ''}`}>{c.status}</span></td>
                    <td>{c.impressions}</td>
                    <td>{c.clicks}</td>
                    <td>{c.ctr}%</td>
                    <td>{c.addToCarts}</td>
                    <td>{c.purchases}</td>
                    <td><b>{inr(c.attributedRevenue)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BANNER EDITOR + LIVE PREVIEW MODAL */}
      {editingBanner && (
        <div className="admin-modal-bg" onClick={() => setEditingBanner(null)}>
          <div className="admin-modal cs-studio-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <span className="adm-eyebrow">BANNER VISUAL EDITOR</span>
                <h2 style={{ margin: '2px 0 0' }}>{editingBanner.isNew ? 'Create Storefront Banner' : `Edit: ${editingBanner.title}`}</h2>
              </div>
              <button type="button" className="admin-btn sm" onClick={() => setEditingBanner(null)}><X size={14} /></button>
            </div>

            <div className="cs-editor-split">
              <div className="cs-editor-form">
                <div className="admin-form-grid">
                  <div className="admin-field">
                    <label>Portal</label>
                    <select
                      value={editingBanner.portal}
                      onChange={(e) => {
                        const portal = e.target.value;
                        const firstPlace = PLACEMENTS.find((p) => p.portal === portal)?.id || 'd2c_hero';
                        setEditingBanner({ ...editingBanner, portal, placement: firstPlace });
                      }}
                    >
                      <option value="D2C">D2C Customer Portal</option>
                      <option value="B2B">B2B Business Workspace</option>
                      <option value="SHARED">Shared Across Both Portals</option>
                    </select>
                  </div>
                  <div className="admin-field">
                    <label>Placement</label>
                    <select
                      value={editingBanner.placement}
                      onChange={(e) => setEditingBanner({ ...editingBanner, placement: e.target.value })}
                    >
                      {PLACEMENTS.filter((p) => p.portal === editingBanner.portal).map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="admin-field" style={{ gridColumn: '1 / -1' }}>
                    <label>Heading *</label>
                    <input value={editingBanner.title} onChange={(e) => setEditingBanner({ ...editingBanner, title: e.target.value })} placeholder="e.g. Monsoon Harvest — Fresh Tellicherry Pepper" />
                  </div>
                  <div className="admin-field" style={{ gridColumn: '1 / -1' }}>
                    <label>Subtitle</label>
                    <textarea rows={2} value={editingBanner.subtitle} onChange={(e) => setEditingBanner({ ...editingBanner, subtitle: e.target.value })} />
                  </div>
                  <div className="admin-field">
                    <label>CTA Button Text</label>
                    <input value={editingBanner.ctaText} onChange={(e) => setEditingBanner({ ...editingBanner, ctaText: e.target.value })} />
                  </div>
                  <div className="admin-field">
                    <label>CTA Destination</label>
                    <select value={editingBanner.ctaTarget} onChange={(e) => setEditingBanner({ ...editingBanner, ctaTarget: e.target.value })}>
                      {CTA_DESTINATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>

                  {/* Drag-and-Drop Banner Replacement Zone + Desktop & Mobile Uploads */}
                  <div className="admin-field" style={{ gridColumn: '1 / -1' }}>
                    <label>Replace Banner Image or Video (Drag &amp; Drop or Select File)</label>
                    <div
                      data-testid="banner-dropzone"
                      className={`cm-dropzone ${draggingZone ? 'dragging' : ''}`}
                      onDragOver={(e) => { e.preventDefault(); setDraggingZone(true); }}
                      onDragLeave={() => setDraggingZone(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDraggingZone(false);
                        const dropped = e.dataTransfer?.files?.[0];
                        if (dropped) processBannerFile(dropped, 'desktopImage');
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#241b16', marginBottom: 4 }}>
                        {uploadingField === 'desktopImage' ? 'Uploading replacement asset...' : 'Drag & drop replacement banner image or MP4/WEBM video here'}
                      </div>
                      <div style={{ fontSize: 12, color: '#77685e', marginBottom: 10 }}>
                        Supports PNG, JPG, WEBP, MP4, WEBM up to 12 MB {assetDimensions ? `· Validated: ${assetDimensions}` : ''}
                      </div>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                        <label className="admin-btn sm primary" style={{ cursor: 'pointer', margin: 0 }}>
                          <Upload size={13} /> Change Banner File
                          <input data-testid="banner-file-input" type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" hidden onChange={(e) => handleUploadImage(e, 'desktopImage')} />
                        </label>
                        <label className="admin-btn sm" style={{ cursor: 'pointer', margin: 0 }}>
                          <Smartphone size={13} /> Mobile Override
                          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => handleUploadImage(e, 'mobileImage')} />
                        </label>
                        <button type="button" className="admin-btn sm" onClick={() => setMediaPickerField('desktopImage')}>
                          Choose from Library
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="admin-field">
                    <label>Background Tone</label>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {['#29201D', '#B64B35', '#416B60', '#F8F5EF'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setEditingBanner({ ...editingBanner, bgColor: hex })}
                          style={{
                            width: 26, height: 26, borderRadius: 6, background: hex,
                            border: editingBanner.bgColor === hex ? '2px solid #B64B35' : '1px solid #d9cec0',
                          }}
                          title={hex}
                        />
                      ))}
                      <input value={editingBanner.bgColor} onChange={(e) => setEditingBanner({ ...editingBanner, bgColor: e.target.value })} style={{ width: 90 }} />
                    </div>
                  </div>
                  <div className="admin-field">
                    <label>Text Align &amp; Focal Point</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select value={editingBanner.textAlign} onChange={(e) => setEditingBanner({ ...editingBanner, textAlign: e.target.value })}>
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                      <select value={editingBanner.imagePosition} onChange={(e) => setEditingBanner({ ...editingBanner, imagePosition: e.target.value })}>
                        <option value="center">Center</option>
                        <option value="top">Top</option>
                        <option value="bottom">Bottom</option>
                      </select>
                    </div>
                  </div>
                  <div className="admin-field">
                    <label>Start Date</label>
                    <input type="date" value={editingBanner.startsAt?.slice(0, 10) || ''} onChange={(e) => setEditingBanner({ ...editingBanner, startsAt: e.target.value })} />
                  </div>
                  <div className="admin-field">
                    <label>End Date</label>
                    <input type="date" value={editingBanner.endsAt?.slice(0, 10) || ''} onChange={(e) => setEditingBanner({ ...editingBanner, endsAt: e.target.value })} />
                  </div>
                  <div className="admin-field">
                    <label>Alt Text (Accessibility)</label>
                    <input value={editingBanner.altText} onChange={(e) => setEditingBanner({ ...editingBanner, altText: e.target.value })} />
                  </div>
                  <div className="admin-field">
                    <label>Priority &amp; Status</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input type="number" min="1" value={editingBanner.priority} onChange={(e) => setEditingBanner({ ...editingBanner, priority: Number(e.target.value) })} style={{ width: 70 }} />
                      <select value={editingBanner.status} onChange={(e) => setEditingBanner({ ...editingBanner, status: e.target.value })}>
                        <option value="draft">Draft</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="live">Live</option>
                        <option value="paused">Paused</option>
                        <option value="expired">Expired</option>
                      </select>
                    </div>
                  </div>
                </div>

                {mediaPickerField && (
                  <div className="cs-picker-drawer">
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <b>Pick from Content Library</b>
                      <button type="button" className="admin-btn sm" onClick={() => setMediaPickerField('')}>Close</button>
                    </div>
                    <div className="cs-media-mini-grid">
                      {media.slice(0, 12).map((m) => (
                        <button
                          key={m.url}
                          type="button"
                          onClick={() => {
                            setEditingBanner((prev) => ({ ...prev, [mediaPickerField]: m.url }));
                            setMediaPickerField('');
                          }}
                        >
                          <img src={m.url} alt={m.name} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Publishing Actions + Safety Confirmation */}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}>
                  <button type="button" className="admin-btn" onClick={() => saveBanner('draft')}>Save as Draft</button>
                  <button type="button" className="admin-btn" onClick={() => saveBanner('scheduled')}>Schedule</button>
                  <button
                    type="button"
                    data-testid="request-publish-btn"
                    className="admin-btn primary"
                    onClick={() => setConfirmPublishOpen(true)}
                  >
                    <CheckCircle2 size={14} /> Publish to Website
                  </button>
                </div>

                {confirmPublishOpen && (
                  <div
                    data-testid="confirm-publish-modal"
                    style={{ marginTop: 12, padding: 14, borderRadius: 12, background: '#fff7eb', border: '1px solid #ecc995' }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#241b16', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={16} color="#a94431" /> Confirm Live Website Banner Publication
                    </div>
                    <p style={{ margin: '6px 0 10px', fontSize: 12.5, color: '#5c4638' }}>
                      This will update ONLY <strong>{PLACEMENTS.find((p) => p.id === editingBanner.placement)?.label || editingBanner.placement}</strong> on the <strong>{editingBanner.portal}</strong> website and archive the previous version in history. Unrelated website sections will remain untouched.
                    </p>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button type="button" className="admin-btn sm" onClick={() => setConfirmPublishOpen(false)}>Cancel</button>
                      <button
                        type="button"
                        data-testid="confirm-publish-yes"
                        className="admin-btn sm primary"
                        onClick={() => {
                          setConfirmPublishOpen(false);
                          saveBanner('live', true);
                        }}
                      >
                        Yes, Publish Replacement Now
                      </button>
                    </div>
                  </div>
                )}

                {/* Banner Version History & One-Click Restore */}
                {editingBanner.versions?.length > 0 && (
                  <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid #eadfd1' }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: '#4f3d33' }}>
                      Banner Version History ({editingBanner.versions.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                      {editingBanner.versions.map((v) => (
                        <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, padding: '6px 10px', background: '#faf6f0', borderRadius: 8 }}>
                          <span>
                            <strong>v{v.versionNumber}</strong> · {v.snapshot?.title?.slice(0, 32)} ({v.savedBy} · {fmtDate(v.createdAt)})
                          </span>
                          <button
                            type="button"
                            className="admin-btn sm"
                            onClick={() => restoreBannerVersion(editingBanner.id, v.id)}
                          >
                            <RotateCcw size={12} /> Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <BannerLivePreview banner={editingBanner} device={previewDevice} setDevice={setPreviewDevice} />
            </div>
          </div>
        </div>
      )}

      {/* WEEKLY MERCHANDISING COLLECTION EDITOR MODAL */}
      {editingColl && (
        <div className="admin-modal-bg" onClick={() => setEditingColl(null)}>
          <div className="admin-modal cs-studio-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <span className="adm-eyebrow">WEEKLY MERCHANDISING MANAGER</span>
                <h2 style={{ margin: '2px 0 0' }}>{editingColl.isNew ? 'New Merchandising Collection' : editingColl.title}</h2>
              </div>
              <button type="button" className="admin-btn sm" onClick={() => setEditingColl(null)}><X size={14} /></button>
            </div>

            <div className="cs-editor-split">
              <div>
                <div className="admin-form-grid">
                  <div className="admin-field">
                    <label>Collection Title *</label>
                    <input value={editingColl.title} onChange={(e) => setEditingColl({ ...editingColl, title: e.target.value })} />
                  </div>
                  <div className="admin-field">
                    <label>Collection Slot</label>
                    <select value={editingColl.collectionType} onChange={(e) => setEditingColl({ ...editingColl, collectionType: e.target.value })}>
                      {COLLECTION_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </div>
                  <div className="admin-field">
                    <label>Target Portal</label>
                    <select value={editingColl.portal} onChange={(e) => setEditingColl({ ...editingColl, portal: e.target.value })}>
                      <option value="D2C">D2C Storefront</option>
                      <option value="B2B">B2B Business Workspace</option>
                      <option value="BOTH">Both D2C &amp; B2B</option>
                    </select>
                  </div>
                  <div className="admin-field">
                    <label>Week / Schedule Window</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input type="date" value={editingColl.startsAt?.slice(0, 10) || ''} onChange={(e) => setEditingColl({ ...editingColl, startsAt: e.target.value })} />
                      <input type="date" value={editingColl.endsAt?.slice(0, 10) || ''} onChange={(e) => setEditingColl({ ...editingColl, endsAt: e.target.value })} />
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 14 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                    Selected Products (Drag to Reorder · {editingColl.items.length} selected)
                  </label>
                  {editingColl.items.length === 0 ? (
                    <div className="adm-empty-banner compact">Select products from the catalogue picker on the right to build this collection.</div>
                  ) : (
                    <div className="cs-order-list">
                      {editingColl.items.map((it, idx) => {
                        const prod = productById.get(Number(it.productId));
                        if (!prod) return null;
                        return (
                          <div
                            key={it.productId}
                            className="cs-order-row"
                            draggable
                            onDragStart={() => setDragIdx(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => { if (dragIdx !== null && dragIdx !== idx) moveItem(dragIdx, idx); setDragIdx(null); }}
                          >
                            <GripVertical size={15} style={{ color: '#A89A8C', cursor: 'grab' }} />
                            <img src={it.promoImage || prod.image} alt={prod.name} className="admin-thumb" />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <b>{prod.name}</b>
                              <div style={{ fontSize: 11, color: '#7D6E63' }}>
                                D2C {inr(prod.price)} · B2B {inr(prod.wholesalePrice)}/kg
                              </div>
                            </div>
                            <input
                              value={it.label || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditingColl((prev) => ({
                                  ...prev,
                                  items: prev.items.map((x, i) => (i === idx ? { ...x, label: val } : x)),
                                }));
                              }}
                              placeholder="Badge (e.g. Trending #1)"
                              style={{ width: 135, height: 30, fontSize: 12, borderRadius: 6, border: '1px solid #E9E0D5', padding: '0 8px' }}
                            />
                            <button type="button" className="admin-btn sm" onClick={() => moveItem(idx, idx - 1)} disabled={idx === 0}><ArrowUp size={12} /></button>
                            <button type="button" className="admin-btn sm" onClick={() => moveItem(idx, idx + 1)} disabled={idx === editingColl.items.length - 1}><ArrowDown size={12} /></button>
                            <button
                              type="button"
                              className="admin-btn sm danger"
                              onClick={() => setEditingColl((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
                  <button type="button" className="admin-btn" onClick={() => saveCollection('draft')}>Save Draft</button>
                  <button type="button" className="admin-btn" onClick={() => saveCollection('scheduled')}>Schedule</button>
                  <button type="button" className="admin-btn primary" onClick={() => saveCollection('live')}>
                    <CheckCircle2 size={14} /> Publish Live to {editingColl.portal}
                  </button>
                </div>
              </div>

              <div className="cs-picker-col">
                <div className="admin-search" style={{ marginBottom: 10, maxWidth: '100%' }}>
                  <Search size={14} />
                  <input value={prodSearch} onChange={(e) => setProdSearch(e.target.value)} placeholder="Search products to add..." />
                </div>
                <div className="cs-prod-picker-list">
                  {filteredCatalog.map((p) => {
                    const added = editingColl.items.some((i) => Number(i.productId) === Number(p.id));
                    return (
                      <div key={p.id} className="cs-prod-pick-row">
                        <img src={p.image} alt={p.name} className="admin-thumb" />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b>{p.name}</b>
                          <small>{p.kind} · {inr(p.price)}</small>
                        </div>
                        <button
                          type="button"
                          className={`admin-btn sm ${added ? '' : 'primary'}`}
                          disabled={added}
                          onClick={() => addProductToCollection(p)}
                        >
                          {added ? 'Added' : 'Add'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
