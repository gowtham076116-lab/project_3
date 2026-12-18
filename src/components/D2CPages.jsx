import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bookmark,
  Check,
  Clock3,
  Copy,
  FlaskConical,
  Heart,
  MessageCircle,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  editorialStories,
  money,
  products,
  purchasableProducts,
  recipes,
  reelsData,
} from '../data/catalog';
import { Empty, Field, MobileBottomSheet, PageIntro, ProductArt, ProductGrid } from './SharedUI';
import { EditorialLookbookSection } from './EditorialLookbookSection';
import { MobileOtpVerifier } from './MobileOtpVerifier';
import { resolveMediaUrl } from '../lib/storagePaths';
import { invokeEdgeFunction, isSupabaseConfigured } from '../services/supabaseClient';
import { triggerSheetsSync } from '../services/sheetsSyncService';

export function ExplorePage({
  query,
  setQuery,
  category,
  setCategory,
  add,
  saved,
  toggleSave,
  onOpenProduct,
  liveProducts,
  creatorBlends = [],
  creators = [],
  go,
  setToast,
}) {
  const [heatFilter, setHeatFilter] = useState('All');
  const [sortBy, setSortBy] = useState('featured');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const catalogSource = liveProducts && liveProducts.length > 0 ? liveProducts : purchasableProducts;

  const productCategories = useMemo(
    () => ['All', 'Most Bought', ...new Set(catalogSource.map((p) => p.kind)), 'Seasonings'],
    [catalogSource]
  );

  // Section 1: Most Bought Spices (from actual bestseller / featured / trending flags, no invented sales numbers)
  const mostBoughtSpices = useMemo(() => {
    const flagged = catalogSource.filter((p) => p.bestseller || p.featured || p.trending);
    const pool = flagged.length >= 4 ? flagged : catalogSource;
    return pool.slice(0, 6);
  }, [catalogSource]);

  // Section 2: Signature Blends
  const signatureBlends = useMemo(() => {
    const sig = catalogSource.filter(
      (p) =>
        p.kind === 'Signature Masalas' ||
        p.collections?.includes('Signature Masalas') ||
        /masala|blend/i.test(p.kind || '')
    );
    return (sig.length ? sig : catalogSource).slice(0, 6);
  }, [catalogSource]);

  // Section 3: Creator Blends (published creator products + creator showcase blends)
  const creatorBlendItems = useMemo(() => {
    const creatorProducts = catalogSource
      .filter((p) => p.sourceType === 'creator' || p.creatorId || p.creatorName)
      .map((p) => ({
        ...p,
        creatorLabel: p.creatorName || creators.find((c) => c.id === p.creatorId)?.name || 'Blendsy Creator',
      }));
    const mappedBlends = (creatorBlends || []).map((b) => {
      const cr = creators.find((c) => c.id === b.creatorId);
      return {
        id: b.id,
        name: b.name,
        kind: b.category || 'Creator Blend',
        note: b.story || b.note || 'Small-batch creator signature blend',
        price: Number(b.price || 249),
        unit: b.unit || '100 g',
        heat: b.heat || 'Medium',
        image: b.image || '/products/garam masala.png',
        creatorLabel: b.creatorName || cr?.name || 'Blendsy Creator',
        purchasable: true,
        sourceType: 'creator',
      };
    });
    const seen = new Set();
    const merged = [];
    for (const item of [...creatorProducts, ...mappedBlends]) {
      const key = String(item.name || item.id).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged.slice(0, 6);
  }, [catalogSource, creatorBlends, creators]);

  const showCuratedSections =
    category === 'All' && !query.trim() && heatFilter === 'All' && sortBy === 'featured';

  const filteredProducts = useMemo(() => {
    const heatRank = { Mild: 1, Medium: 2, Hot: 3, Varies: 4 };
    const searchablePool = [...catalogSource, ...creatorBlendItems.filter((cb) => !catalogSource.some((p) => String(p.id) === String(cb.id)))];
    const q = query.trim().toLowerCase();
    const list = searchablePool.filter((p) => {
      const catOk =
        category === 'All' ||
        (category === 'Most Bought'
          ? Boolean(p.bestseller || p.featured || p.trending) || catalogSource.indexOf(p) < 8
          : p.kind === category || p.collections?.includes(category));
      const heatOk = heatFilter === 'All' || p.heat === heatFilter;
      const ingredientsStr = Array.isArray(p.ingredients)
        ? p.ingredients.map((i) => (typeof i === 'string' ? i : i.name || '')).join(' ')
        : '';
      const qOk = !q || `${p.name} ${p.kind || ''} ${p.note || ''} ${p.origin || ''} ${p.creatorLabel || ''} ${ingredientsStr}`
        .toLowerCase()
        .includes(q);
      return catOk && heatOk && qOk;
    });
    if (sortBy === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'heat-asc') {
      return [...list].sort((a, b) => (heatRank[a.heat] || 9) - (heatRank[b.heat] || 9));
    }
    return list;
  }, [catalogSource, creatorBlendItems, category, heatFilter, query, sortBy]);

  const handleBuyNow = (p) => {
    add(p);
    go?.('Checkout');
  };

  const renderShelfCard = (p, extraSubtitle, isCreatorCard = false) => {
    const isSaved = saved.some((s) => String(s) === String(p.id) || (typeof s === 'object' && String(s.id) === String(p.id)));
    return (
      <article className={`product-card explore-shelf-card ${isCreatorCard ? 'is-creator-product' : ''} palette-${p.palette || 'cacao'}`} key={p.id}>
        <div
          className="product-image product-image-real"
          onClick={() => onOpenProduct?.(p)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenProduct?.(p);
            }
          }}
        >
          <ProductArt product={p} />
          <button
            type="button"
            className={`save-btn ${isSaved ? 'saved' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleSave(p.id);
            }}
            aria-label={isSaved ? `Remove ${p.name} from saved` : `Save ${p.name}`}
          >
            <Heart size={16} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
          <span className="product-kind">
            {isCreatorCard ? `CREATOR · ${p.creatorLabel || 'Blendsy'}` : p.kind}
          </span>
        </div>
        <div className="product-info">
          <div>
            <h3 onClick={() => onOpenProduct?.(p)}>{p.name}</h3>
            <p>{extraSubtitle || p.note}</p>
          </div>
          <div className="product-meta">
            <span>{p.heat || 'Medium'} · {p.unit || '100 g'}</span>
            <strong className="num-tabular">{Number(p.price) > 0 ? money(p.price) : 'View'}</strong>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="btn add-btn"
              onClick={() => add(p)}
            >
              <Plus size={15} /> Add to cart
            </button>
            <button
              type="button"
              className="btn primary"
              style={{ minHeight: 40, padding: '8px 10px', justifyContent: 'center', fontSize: 13 }}
              onClick={() => handleBuyNow(p)}
            >
              Buy now
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <PageIntro
        eyebrow="THE FLAVOUR SHELF"
        title="Find your kind of flavour."
        desc="Discover our most bought spices, signature masalas, custom Blend Lab creations, and creator blends."
      />
      <div className="catalog-tools">
        <div className="tools-top">
          <div className="searchbox">
            <Search size={17} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search spices, blends and origins"
              aria-label="Search spices and blends"
            />
          </div>
          <button
            type="button"
            className="mobile-filter-trigger"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="Open filters and sort"
          >
            <SlidersHorizontal size={15} />
            <span>Filter</span>
            {(heatFilter !== 'All' || sortBy !== 'featured') && <i className="filter-dot" />}
          </button>
          <div className="tools-selects">
            <label className="inline-select">
              <SlidersHorizontal size={14} />
              <span>Heat</span>
              <select value={heatFilter} onChange={(e) => setHeatFilter(e.target.value)}>
                <option value="All">All levels</option>
                <option value="Mild">Mild</option>
                <option value="Medium">Medium</option>
                <option value="Hot">Hot</option>
              </select>
            </label>
            <label className="inline-select">
              <span>Sort</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="featured">Featured</option>
                <option value="name">Name (A–Z)</option>
                <option value="heat-asc">Heat (Mild → Hot)</option>
              </select>
            </label>
          </div>
        </div>
        <div className="chips">
          {productCategories.map((c) => (
            <button
              type="button"
              className={category === c ? 'chip active' : 'chip'}
              key={c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {showCuratedSections ? (
        <div className="explore-curated-sections">
          {/* Section 1: Most Bought Spices */}
          <section className="explore-cat-section" aria-label="Most Bought Spices">
            <div className="explore-cat-head">
              <div>
                <span className="eyebrow">CUSTOMER FAVOURITES</span>
                <h2>Most Bought Spices</h2>
              </div>
              <button
                type="button"
                className="explore-view-more"
                data-testid="view-more-most-bought"
                onClick={() => setCategory('Most Bought')}
              >
                View More <ArrowRight size={14} />
              </button>
            </div>
            <div className="explore-shelf-track explore-mobile-two-col" data-testid="explore-most-bought-grid">
              {mostBoughtSpices.map((p) => renderShelfCard(p))}
            </div>
          </section>

          {/* Section 2: Signature Blends / Create Your Own */}
          <section className="explore-cat-section" aria-label="Signature Blends and Create Your Own">
            <div className="explore-cat-head">
              <div>
                <span className="eyebrow">CRAFTED &amp; BESPOKE</span>
                <h2>Signature Blends &amp; Create Your Own</h2>
              </div>
              <button
                type="button"
                className="explore-view-more"
                data-testid="view-more-signature"
                onClick={() => setCategory('Signature Masalas')}
              >
                View More <ArrowRight size={14} />
              </button>
            </div>
            <div className="explore-shelf-track">
              <article className="product-card explore-shelf-card explore-create-card">
                <div className="explore-create-body">
                  <span className="eyebrow">3D BLEND LAB</span>
                  <h3>Create Your Own Blend</h3>
                  <p>Pick your spices, dial custom gram ratios, watch them grind in 3D, and design your jar label.</p>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => go?.('Blend Lab')}
                  >
                    Open Blend Lab <ArrowRight size={15} />
                  </button>
                </div>
              </article>
              {signatureBlends.map((p) => renderShelfCard(p))}
            </div>
          </section>

          {/* Section 3: Creator Blends */}
          <section className="explore-cat-section" aria-label="Creator Blends">
            <div className="explore-cat-head">
              <div>
                <span className="eyebrow">SMALL-BATCH MAKERS</span>
                <h2>Creator Blends</h2>
              </div>
              <button
                type="button"
                className="explore-view-more"
                data-testid="view-more-creators"
                onClick={() => go?.('Blend Creators')}
              >
                View More <ArrowRight size={14} />
              </button>
            </div>
            <div className="explore-shelf-track">
              {creatorBlendItems.map((p) => renderShelfCard(p, `By ${p.creatorLabel} · ${p.note}`, true))}
            </div>
          </section>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>
              {category !== 'All' ? category : 'Filtered Spices'} ({filteredProducts.length})
            </strong>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setCategory('All');
                setQuery('');
                setHeatFilter('All');
                setSortBy('featured');
              }}
            >
              ← Back to Explore Sections
            </button>
          </div>
          {filteredProducts.length > 0 ? (
            <ProductGrid
              items={filteredProducts}
              add={add}
              saved={saved}
              toggleSave={toggleSave}
              onOpen={onOpenProduct}
              onBuyNow={handleBuyNow}
            />
          ) : (
            <Empty
              title="No matching spices found"
              desc="Try clearing your search or choosing another heat level or category."
              action="Reset filters"
              onAction={() => {
                setQuery('');
                setCategory('All');
                setHeatFilter('All');
              }}
            />
          )}
        </>
      )}

      <EditorialLookbookSection
        onOpenProduct={onOpenProduct}
        add={add}
        setToast={setToast}
        liveProducts={catalogSource}
      />

      <MobileBottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter & Sort"
        footer={
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn light"
              style={{ flex: 1 }}
              onClick={() => {
                setHeatFilter('All');
                setSortBy('featured');
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn primary"
              style={{ flex: 1.5 }}
              onClick={() => setFilterSheetOpen(false)}
            >
              Apply ({filteredProducts.length})
            </button>
          </div>
        }
      >
        <div className="sheet-section">
          <span className="sheet-label">Heat level</span>
          <div className="sheet-pill-row">
            {['All', 'Mild', 'Medium', 'Hot'].map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${heatFilter === lvl ? 'active' : ''}`}
                onClick={() => setHeatFilter(lvl)}
              >
                {lvl === 'All' ? 'All levels' : lvl}
              </button>
            ))}
          </div>
        </div>
        <div className="sheet-section">
          <span className="sheet-label">Sort by</span>
          <div className="sheet-pill-row">
            {[
              ['featured', 'Featured'],
              ['name', 'Name (A–Z)'],
              ['heat-asc', 'Heat (Mild → Hot)'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`chip ${sortBy === val ? 'active' : ''}`}
                onClick={() => setSortBy(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </MobileBottomSheet>
    </>
  );
}

export function ProductDetailsPage({
  product,
  add,
  onBuyNow,
  saved,
  toggleSave,
  onBack,
  onGoStudio,
}) {
  const [pack, setPack] = useState(product.packSizes?.[0] || product.unit);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setPack(product.packSizes?.[0] || product.unit || '100 g');
    setQty(1);
  }, [product?.id]);

  const activePrice = useMemo(() => {
    const matchedVariant = Array.isArray(product.variants)
      ? product.variants.find((v) => String(v.pack_size || v.unit || '').toLowerCase() === String(pack || '').toLowerCase())
      : null;
    if (matchedVariant && Number(matchedVariant.price) > 0) return Number(matchedVariant.price);
    const base = Number(product.price || 0);
    if (!base) return 0;
    const packStr = String(pack || '').toLowerCase();
    if (packStr.includes('500')) return Math.round(base * 4.3);
    if (packStr.includes('250')) return Math.round(base * 2.3);
    if (packStr.includes('1 kg') || packStr.includes('1000')) return Number(product.wholesalePrice) || Math.round(base * 8);
    return base;
  }, [product, pack]);

  const isSaved = saved.some((s) => String(s) === String(product.id));
  const isPurchasable = product.purchasable !== false;

  return (
    <>
      <button type="button" className="back-link" onClick={onBack}>
        <ArrowLeft size={15} /> Back to catalogue
      </button>
      <div className={`detail-product palette-${product.palette || 'cacao'}`}>
        <div className="detail-media">
          <img src={product.image} alt={product.name} />
        </div>
        <div className="detail-copy">
          <span className="eyebrow">{product.kind.toUpperCase()}</span>
          <h1>{product.name}</h1>
          <p className="detail-lead">{product.note}</p>
          {product.origin && <p className="detail-origin">{product.origin}</p>}

          <div className="detail-price-row">
            <strong className="detail-price-hero num-tabular">
              {activePrice > 0 ? money(activePrice) : 'Price on request'}
            </strong>
            <span className="detail-stock-pill">
              {isPurchasable ? 'In stock · Fresh-milled weekly' : 'Editorial story'}
            </span>
          </div>

          <div className="detail-specs">
            <div>
              <span>Heat level</span>
              <b>{product.heat}</b>
            </div>
            <div>
              <span>Pack weight</span>
              <b>{pack}</b>
            </div>
            <div>
              <span>Milling</span>
              <b>Small-batch stone milled</b>
            </div>
          </div>

          {product.packSizes && (
            <div className="pack-picker">
              <span>Pack size</span>
              <div className="chips">
                {product.packSizes.map((sz) => (
                  <button
                    type="button"
                    key={sz}
                    className={pack === sz ? 'chip active' : 'chip'}
                    onClick={() => setPack(sz)}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="detail-actions">
            {isPurchasable && (
              <button
                type="button"
                className="btn primary detail-desktop-add"
                onClick={() => add({ ...product, unit: pack, price: activePrice || product.price }, qty)}
              >
                <Plus size={16} /> Add {pack} to cart
              </button>
            )}
            {isPurchasable && onBuyNow && (
              <button
                type="button"
                className="btn primary"
                onClick={() => onBuyNow({ ...product, unit: pack, price: activePrice || product.price }, qty)}
              >
                Buy now <ArrowRight size={15} />
              </button>
            )}
            <button
              type="button"
              className="btn light"
              onClick={() => toggleSave(product.id)}
            >
              <Heart size={16} fill={isSaved ? 'currentColor' : 'none'} />
              {isSaved ? 'Saved in Pantry' : 'Save to Pantry'}
            </button>
            <button type="button" className="btn dark" onClick={onGoStudio}>
              <FlaskConical size={16} /> Create your customise blend
            </button>
          </div>
        </div>
      </div>

      {isPurchasable && (
        <div className="mobile-sticky-cta-bar" aria-label="Quick add to cart">
          <div className="sticky-qty-stepper">
            <button
              type="button"
              aria-label="Decrease quantity"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
            >
              <Minus size={14} />
            </button>
            <b className="num-tabular">{qty}</b>
            <button
              type="button"
              aria-label="Increase quantity"
              onClick={() => setQty((q) => Math.min(20, q + 1))}
            >
              <Plus size={14} />
            </button>
          </div>
          <button
            type="button"
            className="btn primary"
            style={{ flex: 1 }}
            onClick={() => add({ ...product, unit: pack, price: activePrice || product.price }, qty)}
          >
            <Plus size={16} /> Add {pack} {activePrice > 0 ? `· ${money(activePrice * qty)}` : ''}
          </button>
        </div>
      )}
    </>
  );
}

export const BLENDIO_AUTO_ADVANCE_MS = 2000;

export function ReelsPage({ onOpenProduct, onOpenRecipe, onOpenCreator, add, liveProducts = [] }) {
  const safeJson = (k, fb) => {
    try {
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : fb;
    } catch {
      return fb;
    }
  };
  const [likes, setLikes] = useState(() => safeJson('blendsy-reel-likes', []));
  const [saves, setSaves] = useState(() => safeJson('blendsy-reel-saves', []));
  const [follows, setFollows] = useState(() => safeJson('blendsy-reel-follows', []));
  const [commentFor, setCommentFor] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [comments, setComments] = useState(() => safeJson('blendsy-reel-comments', {}));
  const [activeIdx, setActiveIdx] = useState(0);
  const [userScrolling, setUserScrolling] = useState(false);
  const feedRef = useRef(null);
  const scrollTimerRef = useRef(null);

  const persist = (key, setter, next) => {
    setter(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const toggle = (list, key, setter, id) => {
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    persist(key, setter, next);
  };

  const share = async (r) => {
    const url = `${window.location.origin}${window.location.pathname}#blendio-${r.id}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Blendio', text: r.caption, url });
      else if (navigator.clipboard) await navigator.clipboard.writeText(url);
    } catch {
      // Ignore user-cancelled share
    }
  };

  const postComment = (id) => {
    if (!commentText.trim()) return;
    const next = { ...comments, [id]: [...(comments[id] || []), commentText.trim()] };
    persist('blendsy-reel-comments', setComments, next);
    setCommentText('');
  };

  // Pause off-screen videos and track active visible Blendio card
  useEffect(() => {
    const container = feedRef.current;
    if (!container) return undefined;
    const cards = Array.from(container.querySelectorAll('.reel-card'));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const idx = Number(entry.target.getAttribute('data-idx'));
          const vid = entry.target.querySelector('video');
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            setActiveIdx(idx);
            vid?.play?.().catch(() => {});
          } else {
            vid?.pause?.();
          }
        });
      },
      { root: container, threshold: [0.55] }
    );
    cards.forEach((c) => observer.observe(c));
    return () => observer.disconnect();
  }, []);

  // Configurable 2-second automatic advance (pauses briefly while user scrolls or comments)
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || userScrolling || commentFor !== null) return undefined;
    const timer = window.setInterval(() => {
      const container = feedRef.current;
      if (!container) return;
      const nextIdx = (activeIdx + 1) % reelsData.length;
      const target = container.querySelector(`[data-idx="${nextIdx}"]`);
      if (target) {
        container.scrollTo({ top: target.offsetTop, behavior: 'smooth' });
        setActiveIdx(nextIdx);
      }
    }, BLENDIO_AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [activeIdx, userScrolling, commentFor]);

  const handleManualScroll = () => {
    setUserScrolling(true);
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => setUserScrolling(false), 1200);
  };

  return (
    <div className="reels-page">
      <PageIntro
        eyebrow="BLENDIO · VERTICAL VIDEO DISCOVERY"
        title="Blendio"
        desc="Discover spice stories, cooking moments and featured Blendsy masalas."
      />
      <div
        className="reels-feed blendio-feed"
        ref={feedRef}
        onWheel={handleManualScroll}
        onTouchMove={handleManualScroll}
      >
        {reelsData.map((r, idx) => {
          const staticProd = products.find((p) => String(p.id) === String(r.productId));
          const linkedProduct =
            liveProducts.find(
              (p) =>
                String(p.id) === String(r.productId) ||
                (staticProd && p.name.toLowerCase() === staticProd.name.toLowerCase())
            ) || staticProd;
          const linkedRecipe = recipes.find((rec) => rec.id === r.recipeId);
          return (
            <article
              className={`reel-card ${activeIdx === idx ? 'is-active' : ''}`}
              id={`blendio-${r.id}`}
              data-idx={idx}
              key={r.id}
            >
              <div className="reel-media">
                {r.type === 'video' ? (
                  <video
                    src={r.src}
                    autoPlay={idx === 0}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                  />
                ) : (
                  <img src={r.src} alt={r.caption} loading="lazy" />
                )}
                <div className="reel-actions">
                  <button
                    type="button"
                    className={likes.includes(r.id) ? 'is-active' : ''}
                    onClick={() => toggle(likes, 'blendsy-reel-likes', setLikes, r.id)}
                    aria-label="Like"
                  >
                    <Heart fill={likes.includes(r.id) ? 'currentColor' : 'none'} />
                    <small>{likes.includes(r.id) ? 'Liked' : 'Like'}</small>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentFor(commentFor === r.id ? null : r.id)}
                    aria-label="Comment"
                  >
                    <MessageCircle />
                    <small>Comment</small>
                  </button>
                  <button
                    type="button"
                    className={saves.includes(r.id) ? 'is-active' : ''}
                    onClick={() => toggle(saves, 'blendsy-reel-saves', setSaves, r.id)}
                    aria-label="Save"
                  >
                    <Bookmark fill={saves.includes(r.id) ? 'currentColor' : 'none'} />
                    <small>Save</small>
                  </button>
                  <button type="button" onClick={() => share(r)} aria-label="Share">
                    <Share2 />
                    <small>Share</small>
                  </button>
                </div>
              </div>
              <div className="reel-copy">
                <div className="reel-creator">
                  <img
                    src={resolveMediaUrl(r.creatorAvatar || '/products/image-10.jpg')}
                    alt={r.creator}
                    className="creator-avatar-img"
                  />
                  <button
                    type="button"
                    className="creator-link-btn"
                    onClick={() => r.creatorId && onOpenCreator?.(r.creatorId)}
                  >
                    @{r.creator}
                  </button>
                  <button
                    type="button"
                    className="follow-btn"
                    onClick={() =>
                      toggle(follows, 'blendsy-reel-follows', setFollows, r.creator)
                    }
                  >
                    {follows.includes(r.creator) ? 'Following' : 'Follow'}
                  </button>
                </div>
                <p>{r.caption}</p>
                {r.productName && (
                  <div className="blendio-featured-tag">
                    Featured blend: <b>{r.productName}</b>
                  </div>
                )}
                <div className="reel-links">
                  {linkedProduct && (
                    <>
                      <button
                        type="button"
                        className="chip"
                        onClick={() => onOpenProduct(linkedProduct)}
                      >
                        View {linkedProduct.name}
                      </button>
                      <button
                        type="button"
                        className="chip active"
                        onClick={() => add?.(linkedProduct)}
                      >
                        + Add to cart
                      </button>
                    </>
                  )}
                  {linkedRecipe && (
                    <button
                      type="button"
                      className="chip"
                      onClick={() => onOpenRecipe(linkedRecipe)}
                    >
                      Recipe: {linkedRecipe.title}
                    </button>
                  )}
                </div>
                {commentFor === r.id && (
                  <div className="reel-comments">
                    <div className="comment-list">
                      {(comments[r.id] || []).length ? (
                        (comments[r.id] || []).map((c, i) => (
                          <p key={i}>
                            <b>You</b> {c}
                          </p>
                        ))
                      ) : (
                        <span className="muted tiny">Be the first to leave a comment.</span>
                      )}
                    </div>
                    <div className="comment-input">
                      <input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && postComment(r.id)}
                        placeholder="Add a comment..."
                      />
                      <button
                        type="button"
                        onClick={() => postComment(r.id)}
                        aria-label="Post comment"
                      >
                        <Send size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function RecipesPage({ onOpenRecipe }) {
  return (
    <>
      <PageIntro
        eyebrow="FROM OUR KITCHEN"
        title="Recipes & Cooking Inspiration"
        desc="Step-by-step dishes crafted around whole spices and Blendsy signature masalas."
      />
      <div className="recipe-grid">
        {recipes.map((r) => (
          <article key={r.id} className={`recipe-card palette-${r.palette}`}>
            <div className="recipe-card-img">
              <img src={r.image} alt={r.title} loading="lazy" />
              <span className="recipe-tag">{r.tag}</span>
            </div>
            <div className="recipe-card-body">
              <h3>{r.title}</h3>
              <p>{r.subtitle}</p>
              <div className="recipe-meta-row">
                <span>
                  <Clock3 size={13} /> Prep {r.prepTime} · Cook {r.cookTime}
                </span>
                <span>
                  <Utensils size={13} /> {r.difficulty}
                </span>
              </div>
              <button type="button" className="btn dark" onClick={() => onOpenRecipe(r)}>
                View full recipe <ArrowRight size={14} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

export function RecipeDetailPage({ recipe, add, onBack, onOpenProduct, liveProducts = [] }) {
  const relatedProducts = (recipe.productIds || [])
    .map((pid) => {
      const staticProd = products.find((p) => String(p.id) === String(pid));
      return (
        liveProducts.find(
          (p) =>
            String(p.id) === String(pid) ||
            (staticProd && p.name.toLowerCase() === staticProd.name.toLowerCase())
        ) || staticProd
      );
    })
    .filter(Boolean);
  return (
    <>
      <button type="button" className="back-link" onClick={onBack}>
        <ArrowLeft size={15} /> All recipes
      </button>
      <article className={`recipe-detail palette-${recipe.palette}`}>
        <div className="recipe-detail-hero">
          <img src={recipe.image} alt={recipe.title} />
          <div>
            <span className="eyebrow">{recipe.tag}</span>
            <h1>{recipe.title}</h1>
            <p>{recipe.subtitle}</p>
            <div className="recipe-meta-row">
              <span>
                <Clock3 size={14} /> Prep: {recipe.prepTime}
              </span>
              <span>
                <Clock3 size={14} /> Cook: {recipe.cookTime}
              </span>
              <span>
                <Utensils size={14} /> {recipe.difficulty} · {recipe.servings}
              </span>
            </div>
          </div>
        </div>
        <div className="recipe-detail-body">
          <div className="recipe-panel">
            <h2>Ingredients</h2>
            <ul>
              {recipe.ingredients.map((ing, idx) => (
                <li key={idx}>{ing}</li>
              ))}
            </ul>
          </div>
          <div className="recipe-panel">
            <h2>Method</h2>
            <ol>
              {recipe.steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
        {relatedProducts.length > 0 && (
          <div className="recipe-spices">
            <h3>Spices used in this recipe</h3>
            <div className="recipe-spice-row">
              {relatedProducts.map((p) => (
                <div className="recipe-spice-chip" key={p.id}>
                  <img src={p.image} alt={p.name} />
                  <div>
                    <b onClick={() => onOpenProduct(p)}>{p.name}</b>
                    <span>{p.unit}</span>
                  </div>
                  <button type="button" className="small-add" onClick={() => add(p)}>
                    <Plus size={14} /> Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </article>
    </>
  );
}

export function MyBlendsPage({
  customBlends,
  onSaveBlend,
  onEditBlend,
  onDuplicateBlend,
  onDeleteBlend,
  onReorderBlend,
  goStudio,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  return (
    <>
      <PageIntro
        eyebrow="PERSONAL BLEND COLLECTION"
        title={`My Blend${customBlends.length > 0 ? ` (${customBlends.length})` : ''}`}
        desc="Your saved spice formulations, custom ratios, and personalised creations."
        action={
          <button type="button" className="btn primary" onClick={goStudio}>
            <Plus size={16} /> New blend in Studio
          </button>
        }
      />
      {customBlends.length === 0 ? (
        <Empty
          title="No custom blends saved yet"
          desc="Open the 3D Blend Studio, mix your spices, and save your signature formulation."
          action="Open Blend Studio"
          onAction={goStudio}
        />
      ) : (
        <div className="saved-grid">
          {customBlends.map((b) => (
            <article className="saved-card blend-card" key={b.id}>
              <div className="saved-art">
                <FlaskConical size={34} />
              </div>
              <div className="saved-head">
                <b>{b.name}</b>
                <span className="pill-badge num-tabular">{b.totalGrams || 100} g</span>
              </div>
              <div className="tiny muted num-tabular" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <span>{Array.isArray(b.ingredients) ? `${b.ingredients.length} ingredients` : 'Custom blend'}</span>
                {b.packageName && <span>· {b.packageName}</span>}
                {Number(b.price) > 0 && <span>· {money(b.price)}</span>}
              </div>
              {Array.isArray(b.ingredients) && b.ingredients.length > 0 ? (
                <p className="blend-comp">
                  {b.ingredients.map((i) => `${i.name} (${i.grams}g)`).join(' · ')}
                </p>
              ) : (
                <p className="blend-comp">Custom Blendsy formulation</p>
              )}
              <div className="saved-actions">
                <button type="button" className="btn primary sm" onClick={() => onReorderBlend(b)}>
                  <RotateCcw size={13} /> Order
                </button>
                <button
                  type="button"
                  className="btn light sm"
                  onClick={() => (onEditBlend ? onEditBlend(b) : goStudio())}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn light sm"
                  onClick={() => onDuplicateBlend(b)}
                  title="Duplicate blend"
                >
                  <Copy size={13} /> Duplicate
                </button>
                {confirmDeleteId === b.id ? (
                  <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn primary sm"
                      onClick={() => {
                        onDeleteBlend(b.id);
                        setConfirmDeleteId(null);
                      }}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      className="btn light sm"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete ${b.name}`}
                    onClick={() => setConfirmDeleteId(b.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

export function MyPantryPage({
  saved,
  customBlends,
  toggleSave,
  add,
  onOpenProduct,
  goExplore,
  goBlends,
}) {
  const savedProducts = saved
    .map((entry) => {
      const id = typeof entry === 'object' ? entry.id : Number(entry) || entry;
      return products.find((p) => p.id === id);
    })
    .filter(Boolean);

  return (
    <>
      <PageIntro
        eyebrow="YOUR SPICE CABINET"
        title="My Pantry"
        desc="Your saved Blendsy products and quick-reorder kitchen staples."
      />
      {savedProducts.length === 0 && customBlends.length === 0 ? (
        <Empty
          title="Your cabinet is waiting"
          desc="Heart any spice or save a custom blend to keep it within reach."
          action="Explore flavours"
          onAction={goExplore}
        />
      ) : (
        <>
          {savedProducts.length > 0 && (
            <div className="saved-grid">
              {savedProducts.map((p) => (
                <article className="saved-card" key={p.id}>
                  <div
                    className="saved-img-wrap"
                    onClick={() => onOpenProduct(p)}
                    role="button"
                    tabIndex={0}
                  >
                    <img src={p.image} alt={p.name} loading="lazy" />
                  </div>
                  <b>{p.name}</b>
                  <span className="muted">
                    {p.kind} · {p.unit}
                  </span>
                  <div className="saved-actions">
                    {p.purchasable !== false && (
                      <button type="button" className="btn primary sm" onClick={() => add(p)}>
                        <Plus size={14} /> Add to cart
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn light sm"
                      onClick={() => toggleSave(p.id)}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {customBlends.length > 0 && (
            <div className="pantry-blends-note">
              <span>You also have {customBlends.length} custom blend(s) saved.</span>
              <button type="button" className="text-link" onClick={goBlends}>
                Open My Blends <ArrowRight size={14} />
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

export function CartAndCheckout({
  page,
  cart,
  mode,
  updateQty,
  remove,
  go,
  onSubmitOrder,
}) {
  const [form, setForm] = useState({
    name: '',
    phone: '',
    address: '',
    city: '',
    pin: '',
  });
  const [errors, setErrors] = useState({});

  const pricedItems = cart.filter((x) => Number(x.price) > 0);
  const unpricedCount = cart.length - pricedItems.length;
  const pricedSubtotal = pricedItems.reduce((s, x) => s + Number(x.price) * x.qty, 0);

  const validateAndSubmit = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Enter your full name';
    if (!/^\d{10}$/.test(form.phone.trim())) e.phone = 'Enter a valid 10-digit phone number';
    if (!form.address.trim()) e.address = 'Enter your delivery address';
    if (!form.city.trim()) e.city = 'Enter your city';
    if (!/^\d{6}$/.test(form.pin.trim())) e.pin = 'Enter a valid 6-digit PIN code';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    onSubmitOrder(form, pricedSubtotal, unpricedCount);
  };

  if (page === 'Cart') {
    return (
      <>
        <PageIntro
          eyebrow="YOUR SELECTION"
          title="The good stuff."
          desc="Review your spices and custom blends before requesting your order."
        />
        {cart.length === 0 ? (
          <Empty
            title="Your cart is taking a little break."
            desc="Find a flavour you love or craft a custom blend and it will show up here."
            action="Explore blends"
            onAction={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
          />
        ) : (
          <div className="cart-layout">
            <div className="cart-list">
              {cart.map((item) => (
                <div className="cart-item" key={item.id}>
                  <ProductArt product={item} />
                  <div className="cart-item-info">
                    <b>{item.name}</b>
                    <span>
                      {item.kind || (item.custom ? 'Custom Blend' : 'Blendsy')} ·{' '}
                      {item.unit || (item.totalGrams ? `${item.totalGrams} g` : 'Standard')}
                    </span>
                    <strong>
                      {Number(item.price) > 0
                        ? `${money(item.price)} each`
                        : 'Price confirmed on quotation'}
                    </strong>
                    <button
                      type="button"
                      className="remove-link"
                      onClick={() => remove(item.id)}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="qty-control">
                    <button
                      type="button"
                      aria-label={`Decrease quantity for ${item.name}`}
                      onClick={() => updateQty(item.id, -1)}
                    >
                      <Minus size={14} />
                    </button>
                    <b>{item.qty}</b>
                    <button
                      type="button"
                      aria-label={`Increase quantity for ${item.name}`}
                      onClick={() => updateQty(item.id, 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="summary-card">
              <span className="eyebrow">ORDER SUMMARY</span>
              <h3>A lovely choice.</h3>
              <div className="summary-line">
                <span>Items</span>
                <b>{cart.reduce((s, x) => s + x.qty, 0)}</b>
              </div>
              <div className="summary-line">
                <span>Priced subtotal</span>
                <b>{pricedItems.length > 0 ? money(pricedSubtotal) : 'Pending pricing'}</b>
              </div>
              {unpricedCount > 0 && (
                <div className="summary-line warning-line">
                  <span>Items awaiting price</span>
                  <b>{unpricedCount}</b>
                </div>
              )}
              <div className="summary-line">
                <span>Delivery & taxes</span>
                <span>Confirmed before payment</span>
              </div>
              <div className="summary-total">
                <span>Total</span>
                <b>
                  {unpricedCount > 0
                    ? 'Pending confirmation'
                    : money(pricedSubtotal)}
                </b>
              </div>
              <button
                type="button"
                className="btn primary full"
                onClick={() => go('Checkout')}
              >
                Continue to checkout <ArrowRight size={16} />
              </button>
              <small>
                Demo mode: live payment gateway is not connected. Orders are saved locally as
                unpaid requests.
              </small>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <PageIntro
        eyebrow="ALMOST THERE"
        title="Let's get it to you."
        desc="Enter your delivery details to save your demo order request."
      />
      <div className="form-card">
        <div className="form-grid">
          <Field
            label="Full name *"
            placeholder="Your name"
            value={form.name}
            onChange={(v) => setForm({ ...form, name: v })}
            error={errors.name}
          />
          <Field
            label="Phone number *"
            placeholder="10-digit mobile number"
            value={form.phone}
            onChange={(v) => setForm({ ...form, phone: v })}
            error={errors.phone}
          />
          <div className={`field wide ${errors.address ? 'has-error' : ''}`}>
            <label>Delivery address *</label>
            <textarea
              placeholder="House / street / area"
              rows="3"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
            {errors.address && <small className="field-error">{errors.address}</small>}
          </div>
          <Field
            label="City *"
            placeholder="City"
            value={form.city}
            onChange={(v) => setForm({ ...form, city: v })}
            error={errors.city}
          />
          <Field
            label="PIN code *"
            placeholder="6-digit PIN code"
            value={form.pin}
            onChange={(v) => setForm({ ...form, pin: v })}
            error={errors.pin}
          />
        </div>
        <div className="checkout-summary">
          <b>{cart.reduce((s, x) => s + x.qty, 0)} items</b>
          <strong>
            {unpricedCount > 0 ? 'Pending price confirmation' : money(pricedSubtotal)}
          </strong>
        </div>
        <button type="button" className="btn primary" onClick={validateAndSubmit}>
          Save demo order <ArrowRight size={16} />
        </button>
        <p className="muted tiny">
          Honest demo status: payment gateway and shipping APIs are not connected yet, so this
          order is recorded locally as &ldquo;Demo Order — Pending Payment & Confirmation&rdquo;.
        </p>
      </div>
    </>
  );
}

export function OrdersPage({ orders, mode, go, onReorder, setToast }) {
  const [selectedOrder, setSelectedOrder] = useState(null);

  return (
    <>
      <PageIntro
        eyebrow="YOUR BLENDSY HISTORY"
        title="Orders, coming right up."
        desc="Inspect order details, review demo status, or reorder your favourites."
      />
      {orders.length ? (
        orders.map((o) => (
          <div className="order-card" key={o.id}>
            <div>
              <span className="eyebrow">{o.id}</span>
              <h3>
                {o.items.length} products ·{' '}
                {o.unpricedCount > 0 ? 'Pending price confirmation' : money(o.total)}
              </h3>
              <span className="muted">Placed {o.date}</span>
            </div>
            <span className="status">
              <i /> {o.status}
            </span>
            <div className="order-actions">
              <button
                type="button"
                className="text-link"
                onClick={() => setSelectedOrder(selectedOrder?.id === o.id ? null : o)}
              >
                {selectedOrder?.id === o.id ? 'Hide details' : 'View details'}
              </button>
              <button type="button" className="btn light sm" onClick={() => onReorder(o)}>
                <RotateCcw size={13} /> Reorder
              </button>
              <button
                type="button"
                className="text-link"
                onClick={() =>
                  setToast('Live carrier tracking requires fulfilment integration.')
                }
              >
                Track <ArrowUpRight size={14} />
              </button>
            </div>
            {selectedOrder?.id === o.id && (
              <div className="order-detail-drawer">
                <b>Items in this order:</b>
                <ul>
                  {o.items.map((it, idx) => (
                    <li key={idx}>
                      {it.name} × {it.qty} ({it.unit || `${it.totalGrams || 100} g`})
                    </li>
                  ))}
                </ul>
                {o.delivery && (
                  <p className="muted tiny">
                    Delivery to: {o.delivery.name}, {o.delivery.address}, {o.delivery.city} –{' '}
                    {o.delivery.pin}
                  </p>
                )}
              </div>
            )}
          </div>
        ))
      ) : (
        <Empty
          title="No orders just yet"
          desc="Your next favourite blend is waiting to be discovered."
          action="Explore blends"
          onAction={() => go(mode === 'B2B' ? 'Wholesale catalogue' : 'Explore')}
        />
      )}
    </>
  );
}

export function ProfilePage({ profile, setProfile, savedCount, blendsCount, go, setToast, onLogout, user }) {
  const saveProfile = async () => {
    localStorage.setItem('blendsy-profile', JSON.stringify(profile));
    if (isSupabaseConfigured()) {
      try {
        await invokeEdgeFunction('auth-hooks/profile', {
          method: 'PATCH',
          body: {
            name: profile.name || '',
            phone: profile.phone || '',
            address: profile.address || '',
            city: profile.city || '',
            pin: profile.pin || '',
            heatPreference: profile.heat || 'Medium',
          },
        });
        triggerSheetsSync('profile_updated');
        setToast('Profile & preferences saved.');
        return;
      } catch (err) {
        setToast(err.message || 'Could not save profile to server.');
        return;
      }
    }
    setToast('Profile & preferences saved locally.');
  };
  return (
    <>
      <PageIntro
        title="Your Blendsy details."
        desc="Manage your personal details, saved address, spice preferences, and account session."
      />
      <div className="mobile-account-quicknav" role="navigation" aria-label="Account shortcuts">
        <button type="button" className="chip" onClick={() => go('My Orders')}>My Orders</button>
        <button type="button" className="chip" onClick={() => go('My Wishlist')}>Wishlist ({savedCount})</button>
        <button type="button" className="chip" onClick={() => go('My Blend')}>My Blend ({blendsCount})</button>
        <button type="button" className="chip" onClick={() => go('Payment')}>Payments</button>
        <button type="button" className="chip" onClick={() => go('All Notifications')}>Notifications</button>
      </div>
      <div className="profile-layout">
        <div className="form-card">
          <div className="form-grid">
            <Field
              label="Full name"
              placeholder="Your name"
              value={profile.name}
              onChange={(v) => setProfile({ ...profile, name: v })}
            />
            <Field
              label="Email address"
              placeholder="you@example.com"
              value={profile.email}
              onChange={(v) => setProfile({ ...profile, email: v })}
            />
            <div className="field">
              <Field
                label="Phone number"
                placeholder="10-digit Indian mobile number"
                value={profile.phone}
                onChange={(v) => {
                  const digits = String(v || '').replace(/\D/g, '').slice(0, 10);
                  setProfile({
                    ...profile,
                    phone: digits,
                    phoneVerified: digits === (profile.verifiedPhone || '') ? Boolean(profile.phoneVerified) : false,
                  });
                }}
              />
              <MobileOtpVerifier
                phone={profile.phone}
                verifiedPhone={profile.verifiedPhone || (profile.phoneVerified ? profile.phone : user?.phoneVerified ? user?.phone : '')}
                isVerified={Boolean(profile.phoneVerified || user?.phoneVerified)}
                persistToProfile
                compact
                setToast={setToast}
                onVerified={(cleanPhone) => {
                  setProfile((prev) => ({
                    ...prev,
                    phone: cleanPhone,
                    verifiedPhone: cleanPhone,
                    phoneVerified: true,
                  }));
                }}
              />
            </div>
            <Field
              label="City"
              placeholder="Your city"
              value={profile.city}
              onChange={(v) => setProfile({ ...profile, city: v })}
            />
            <div className="field wide">
              <label>Default delivery address</label>
              <textarea
                rows="2"
                placeholder="House / street / PIN code"
                value={profile.address || ''}
                onChange={(e) => setProfile({ ...profile, address: e.target.value })}
              />
            </div>
            <div className="field wide">
              <label>Preferred heat level</label>
              <div className="chips">
                {['Mild', 'Medium', 'Hot'].map((h) => (
                  <button
                    type="button"
                    key={h}
                    className={profile.heat === h ? 'chip active' : 'chip'}
                    onClick={() => setProfile({ ...profile, heat: h })}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <button type="button" className="btn primary" onClick={saveProfile}>
            Save changes <Check size={16} />
          </button>
          <p className="muted tiny">Account details are stored locally in this browser session.</p>
        </div>
        <div className="profile-side">
          <div className="metric-card tone-cardamom">
            <span>Saved Pantry Items</span>
            <b>{savedCount}</b>
            <button type="button" className="text-link" onClick={() => go('My Pantry')}>
              Open My Pantry <ArrowRight size={14} />
            </button>
          </div>
          <div className="metric-card tone-lavender">
            <span>Custom Blends</span>
            <b>{blendsCount}</b>
            <button type="button" className="text-link" onClick={() => go('My Blend')}>
              Open My Blends <ArrowRight size={14} />
            </button>
          </div>
          {onLogout && (
            <div className="metric-card profile-signout-card">
              <span>Account Session</span>
              <p className="muted tiny" style={{ margin: '4px 0 12px' }}>
                Signed in as <b>{user?.email || profile?.email || 'Blendsy Member'}</b>
              </p>
              <button
                type="button"
                className="btn light full"
                onClick={onLogout}
                data-testid="profile-signout-btn"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
