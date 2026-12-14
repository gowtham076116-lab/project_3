import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Play,
  Users,
  Utensils,
} from 'lucide-react';
import {
  money,
  products,
  purchasableProducts,
  recipes,
  reelsData,
  shopCategories,
} from '../data/catalog';
import { AnimatedIcon, ProductShelf } from './SharedUI';

const showcaseSlides = [
  {
    id: 'trending-masalas',
    eyebrow: 'SIGNATURE MASALA',
    title: 'Coastal Fish Fry Masala',
    subtitle: 'Sun-dried Byadgi chillies, Malabar pepper & roasted fenugreek.',
    video: '/home page bar animation/Untitled - November 26, 2026 at 15.40.29-1.mp4',
    poster: '/products/fish fry masala.png',
    productId: 2,
    ctaLabel: 'Shop Masala',
  },
  {
    id: 'botanical-spices',
    eyebrow: 'SINGLE-ORIGIN HARVEST',
    title: 'Whole Spices Collection',
    subtitle: 'Aromatic green cardamom, Tellicherry peppercorns & estate cloves.',
    video: '/home page bar animation/Untitled - November 26, 2026 at 15.40.29-2.mp4',
    poster: '/products/image-14.jpg',
    targetKind: 'Whole Spices',
    ctaLabel: 'Explore Whole Spices',
  },
  {
    id: 'signature-blends',
    eyebrow: 'HERITAGE ROASTS',
    title: 'Chef Garam Masala & Blends',
    subtitle: 'Small-batch stone-milled blends crafted for everyday Indian kitchens.',
    video: '/home page bar animation/Untitled - November 26, 2026 at 15.40.29-3.mp4',
    poster: '/products/garam masala.png',
    productId: 3,
    ctaLabel: 'View Blend',
  },
  {
    id: 'build-your-blend',
    eyebrow: '3D BLEND LAB',
    title: 'Craft Your Signature Masala',
    subtitle: 'Pick your jar, dial in custom gram ratios & personalise your label.',
    video: '/home page bar animation/Untitled - November 26, 2026 at 15.40.29-4.mp4',
    poster: '/products/belndsy jar.jpeg',
    actionPage: 'Blend Lab',
    ctaLabel: 'Open Blend Lab',
  },
  {
    id: 'dec07-banner-1',
    eyebrow: 'BLENDSY COLLECTION',
    title: 'Freshly Stone-Milled Spices',
    subtitle: 'Single-origin Indian harvests crafted in small batches.',
    video: '/home page bar animation/Untitled - December 07, 2026 at 10.24.10-1.mp4',
    poster: '/products/turmeric powder.png',
    actionPage: 'Explore',
    ctaLabel: 'Explore Spices',
  },
  {
    id: 'dec07-banner-2',
    eyebrow: 'AROMA LOCKED',
    title: 'Pure Flavours, Sealed Fresh',
    subtitle: 'Discover signature masalas and everyday kitchen essentials.',
    video: '/home page bar animation/Untitled - December 07, 2026 at 10.24.10-2.mp4',
    poster: '/products/belndsy pouch.jpeg',
    actionPage: 'Explore',
    ctaLabel: 'Shop Now',
  },
  {
    id: 'dec07-banner-3',
    eyebrow: 'FEATURED SHOWCASE',
    title: 'Blendsy Signature Series',
    subtitle: 'Curated spice jars and heritage regional blends.',
    video: '',
    poster: '/home page bar animation/Untitled - December 07, 2026 at 10.24.10-3.png',
    actionPage: 'Explore',
    ctaLabel: 'View Collection',
  },
  {
    id: 'dec07-banner-4',
    eyebrow: 'CUSTOM BLENDING',
    title: 'Make Flavour Unmistakably Yours',
    subtitle: 'Explore whole spices, regional masalas, or build your own blend.',
    video: '/home page bar animation/Untitled - December 07, 2026 at 10.24.10-4.mp4',
    poster: '/products/image-12.jpg',
    actionPage: 'Blend Lab',
    ctaLabel: 'Open Blend Lab',
  },
];

const freshGalleryHighlights = [
  {
    id: 'cultivation',
    stage: '01 · CULTIVATION',
    title: 'Estate-Grown Spice Farms',
    image: '/images/fresh-gallery/hero-plantation.jpg',
  },
  {
    id: 'harvesting',
    stage: '02 · HARVESTING',
    title: 'Peak-Aroma Hand Picking',
    image: '/images/fresh-gallery/harvest-chilli-baskets.jpg',
  },
  {
    id: 'sorting',
    stage: '03 · SORTING & DRYING',
    title: 'Sun-Cured Whole Lots',
    image: '/images/fresh-gallery/harvest-turmeric-roots.jpg',
  },
  {
    id: 'quality',
    stage: '04 · QUALITY & PACKING',
    title: 'Lab-Checked & Sealed Fresh',
    image: '/images/fresh-gallery/turmeric-inspection.jpg',
  },
];

function SafeVideoBanner({ src, poster, alt, className = '', ariaLabel, active = true, eagerPoster = false }) {
  const wrapRef = useRef(null);
  const vidRef = useRef(null);
  const [inView, setInView] = useState(eagerPoster);
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
        } else if (vidRef.current && !vidRef.current.paused) {
          vidRef.current.pause();
        }
      },
      { rootMargin: '200px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const shouldLoadVideo = Boolean(!videoError && src && active && inView);

  useEffect(() => {
    const v = vidRef.current;
    if (!v) return;
    if (shouldLoadVideo) {
      v.play?.().catch(() => {});
    } else if (!v.paused) {
      v.pause();
    }
  }, [shouldLoadVideo]);

  return (
    <div ref={wrapRef} className={`safe-video-wrap ${className}`}>
      <img
        src={encodeURI(poster)}
        alt={alt}
        className={`safe-video-poster ${videoReady && !videoError && src && active ? 'is-hidden' : ''}`}
        loading={eagerPoster ? 'eager' : 'lazy'}
        decoding="async"
      />
      {shouldLoadVideo && (
        <video
          ref={vidRef}
          className={`safe-video-el ${videoReady ? 'is-ready' : ''}`}
          src={encodeURI(src)}
          poster={encodeURI(poster)}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={ariaLabel || alt}
          onLoadedData={() => setVideoReady(true)}
          onError={() => setVideoError(true)}
        />
      )}
    </div>
  );
}

export function HomeShowcase({
  go,
  add,
  saved,
  toggleSave,
  onOpenProduct,
  onSelectCategory,
  onOpenRecipe,
  onOpenReel,
  liveProducts,
  liveBanners = [],
  liveCollections = [],
  trackEvent,
  isVerifiedCreator = false,
}) {
  const activeProducts = liveProducts && liveProducts.length > 0 ? liveProducts : purchasableProducts;
  const bestsellers = activeProducts.filter((p) => p.bestseller);
  const d2cHeroBanner = liveBanners.find((b) => b.portal === 'D2C' && b.placement === 'd2c_hero');
  const d2cPromoBanner = liveBanners.find((b) => b.portal === 'D2C' && b.placement === 'd2c_promo_strip');
  const d2cTrendingBanner = liveBanners.find((b) => b.portal === 'D2C' && b.placement === 'd2c_trending');
  const d2cCampaignBanner = liveBanners.find((b) => b.portal === 'D2C' && b.placement === 'd2c_campaign');
  const d2cCategoryBanner = liveBanners.find((b) => b.portal === 'D2C' && b.placement === 'd2c_category');
  const d2cEditorialBanner = liveBanners.find((b) => b.portal === 'D2C' && b.placement === 'd2c_editorial');
  const d2cTrending = liveCollections.find((c) => (c.portal === 'D2C' || c.portal === 'BOTH') && c.items?.length > 0);

  useEffect(() => {
    if (d2cPromoBanner && trackEvent) {
      trackEvent('banner_impression', 'banner', d2cPromoBanner.id);
    }
  }, [d2cPromoBanner?.id]);
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const heroRef = useRef(null);
  const touchStart = useRef({ x: 0, y: 0, active: false });
  const lastTapRef = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    setReducedMotion(mq.matches);
    const handler = (e) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion) return undefined;
    const timer = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % showcaseSlides.length);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return undefined;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        if (!heroRef.current) return;
        const rect = heroRef.current.getBoundingClientRect();
        const total = Math.max(1, rect.height);
        const progress = Math.min(1, Math.max(0, -rect.top / total));
        setScrollProgress(progress);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  const stepSlide = (dir) => {
    setPaused(true);
    setSlideIdx((i) => (i + dir + showcaseSlides.length) % showcaseSlides.length);
  };

  const handleTouchStart = (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    touchStart.current = { x: t.clientX, y: t.clientY, active: true };
  };

  const handleTouchEnd = (e) => {
    if (!touchStart.current.active) return;
    const t = e.changedTouches?.[0];
    touchStart.current.active = false;
    if (!t) return;
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      stepSlide(dx < 0 ? 1 : -1);
      return;
    }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && !e.target.closest('button')) {
      const now = Date.now();
      if (now - lastTapRef.current < 320) {
        setPaused((p) => !p);
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const handleDoubleClick = (e) => {
    if (e.target.closest('button')) return;
    setPaused((p) => !p);
  };

  const handleSlideCta = (slide) => {
    if (slide.productId) {
      const staticMatch = products.find((p) => String(p.id) === String(slide.productId));
      const found =
        activeProducts.find(
          (p) =>
            String(p.id) === String(slide.productId) ||
            (staticMatch && p.name.toLowerCase() === staticMatch.name.toLowerCase())
        ) || staticMatch;
      if (found) {
        onOpenProduct(found);
        return;
      }
    }
    if (slide.targetKind) {
      onSelectCategory(slide.targetKind);
      return;
    }
    if (slide.actionPage) {
      go(slide.actionPage);
      return;
    }
    go('Explore');
  };

  return (
    <div className="home-flow">
      {/* 1. FLAVOUR IN MOTION (FIRST HERO — GUARANTEED VISUAL FALLBACK + CLEAR CTA) */}
      <section
        ref={heroRef}
        className="showcase-section first-hero"
        aria-label="Flavour in Motion"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onDoubleClick={handleDoubleClick}
        onTouchStart={(e) => {
          setPaused(true);
          handleTouchStart(e);
        }}
        onTouchEnd={handleTouchEnd}
      >
        <div className="showcase-top">
          <div>
            <h1>Flavour in Motion</h1>
          </div>
          <div className="showcase-controls">
            <button
              type="button"
              className="showcase-icon-btn"
              onClick={() => stepSlide(-1)}
              aria-label="Previous showcase slide"
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              className="showcase-icon-btn"
              onClick={() => stepSlide(1)}
              aria-label="Next showcase slide"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>

        <div className="showcase-viewport" data-testid="flavour-in-motion-viewport">
          <div
            className="showcase-track"
            style={{
              transform: `translate3d(-${slideIdx * 100}%, 0, 0)`,
            }}
          >
            {showcaseSlides.map((slide, idx) => {
              const linkedProduct = slide.productId
                ? activeProducts.find((p) => String(p.id) === String(slide.productId)) ||
                  products.find((p) => String(p.id) === String(slide.productId))
                : null;
              return (
                <article
                  key={slide.id}
                  className={`showcase-slide is-video-banner ${
                    idx === slideIdx ? 'is-active' : ''
                  }`}
                  aria-hidden={idx !== slideIdx}
                  role="button"
                  tabIndex={idx === slideIdx ? 0 : -1}
                  aria-label={slide.title}
                  onClick={() => handleSlideCta(slide)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSlideCta(slide);
                    }
                  }}
                >
                  <SafeVideoBanner
                    src={slide.video}
                    poster={slide.poster}
                    alt={slide.title}
                    className="showcase-banner-video"
                    active={idx === slideIdx}
                    eagerPoster={idx === 0}
                  />
                  <div className="showcase-slide-scrim">
                    <div className="showcase-slide-copy">
                      <span className="showcase-slide-eyebrow">{slide.eyebrow}</span>
                      <h2>{slide.title}</h2>
                      <p>{slide.subtitle}</p>
                    </div>
                    <div className="showcase-slide-action">
                      {linkedProduct?.price > 0 && (
                        <span className="showcase-slide-price num-tabular">
                          {money(linkedProduct.price)} · {linkedProduct.unit || '100 g'}
                        </span>
                      )}
                      <span className="showcase-slide-cta">
                        {slide.ctaLabel} <ArrowRight size={14} />
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <div className="showcase-dots-minimal" role="tablist" aria-label="Showcase slides">
          {showcaseSlides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === slideIdx}
              aria-label={slide.title}
              className={`showcase-pill-dot ${idx === slideIdx ? 'active' : ''}`}
              onClick={() => {
                setPaused(true);
                setSlideIdx(idx);
              }}
            />
          ))}
        </div>
      </section>

      {/* LIVE ADMIN-MANAGED D2C HERO BANNER (d2c_hero) */}
      {d2cHeroBanner && (
        <section
          data-placement="d2c_hero"
          className={`live-studio-banner ${
            d2cHeroBanner.desktop_image || d2cHeroBanner.video_url ? 'has-media' : ''
          }`}
          style={{
            background: d2cHeroBanner.bg_color || '#29201D',
            color: (d2cHeroBanner.bg_color || '').toLowerCase() === '#f8f5ef' ? '#29201D' : '#FFFFFF',
          }}
        >
          <div className="live-studio-copy">
            <h2>{d2cHeroBanner.title}</h2>
            {d2cHeroBanner.subtitle && <p>{d2cHeroBanner.subtitle}</p>}
            {d2cHeroBanner.cta_text && (
              <button
                type="button"
                className="btn light"
                onClick={() => {
                  trackEvent?.('banner_click', 'banner', d2cHeroBanner.id);
                  go(d2cHeroBanner.cta_target || 'Explore');
                }}
              >
                {d2cHeroBanner.cta_text}
              </button>
            )}
          </div>
          {(d2cHeroBanner.video_url || d2cHeroBanner.desktop_image) && (
            <div className="live-studio-media">
              {d2cHeroBanner.video_url ? (
                <SafeVideoBanner
                  src={d2cHeroBanner.video_url}
                  poster={d2cHeroBanner.desktop_image || '/products/garam masala.png'}
                  alt={d2cHeroBanner.alt_text || d2cHeroBanner.title}
                />
              ) : (
                <img
                  src={d2cHeroBanner.desktop_image}
                  alt={d2cHeroBanner.alt_text || d2cHeroBanner.title}
                  style={{ objectPosition: d2cHeroBanner.image_position || 'center' }}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* LIVE ADMIN-CURATED WEEKLY TRENDING COLLECTION */}
      {d2cTrending && (
        <section className="home-section">
          <div className="section-head">
            <div>
              <h2>{d2cTrending.title}</h2>
            </div>
            <button type="button" className="text-link" onClick={() => go('Explore')}>
              View all
            </button>
          </div>
          <ProductShelf
            items={d2cTrending.items}
            add={(item) => {
              trackEvent?.('add_to_cart', 'collection', d2cTrending.id, { productId: item.id, revenue: item.price });
              add(item);
            }}
            saved={saved}
            toggleSave={toggleSave}
            onOpen={(item) => {
              trackEvent?.('product_view', 'collection', d2cTrending.id, { productId: item.id });
              onOpenProduct(item);
            }}
          />
        </section>
      )}

      {/* 2. SHOP BY CATEGORY — 2-COLUMN MOBILE GRID (3 ROWS OF 2) */}
      <section className="home-section category-strip-section" aria-label="Shop by Category">
        <div className="section-head">
          <div>
            <h2>Shop by Category</h2>
          </div>
          <button type="button" className="text-link" onClick={() => onSelectCategory('All')}>
            Explore all
          </button>
        </div>
        <div className="category-six-grid" data-testid="home-category-grid">
          {shopCategories.map((cat) => (
            <button
              type="button"
              key={cat.id}
              className="category-tile"
              onClick={() =>
                cat.actionPage ? go(cat.actionPage) : onSelectCategory(cat.targetKind)
              }
            >
              <div className="category-tile-photo">
                <img src={cat.image} alt={cat.title} loading="eager" />
              </div>
              <span className="category-tile-name">{cat.title}</span>
            </button>
          ))}
        </div>
      </section>

      {/* LIVE ADMIN-MANAGED D2C CATEGORY BANNER (d2c_category) */}
      {d2cCategoryBanner && (
        <section
          data-placement="d2c_category"
          className={`live-studio-banner ${
            d2cCategoryBanner.desktop_image || d2cCategoryBanner.video_url ? 'has-media' : ''
          }`}
          style={{
            background: d2cCategoryBanner.bg_color || '#263C32',
            color: (d2cCategoryBanner.bg_color || '').toLowerCase() === '#f8f5ef' ? '#29201D' : '#FFFFFF',
          }}
        >
          <div className="live-studio-copy">
            <h2>{d2cCategoryBanner.title}</h2>
            {d2cCategoryBanner.subtitle && <p>{d2cCategoryBanner.subtitle}</p>}
            {d2cCategoryBanner.cta_text && (
              <button
                type="button"
                className="btn light"
                onClick={() => {
                  trackEvent?.('banner_click', 'banner', d2cCategoryBanner.id);
                  go(d2cCategoryBanner.cta_target || 'Explore');
                }}
              >
                {d2cCategoryBanner.cta_text}
              </button>
            )}
          </div>
          {(d2cCategoryBanner.video_url || d2cCategoryBanner.desktop_image) && (
            <div className="live-studio-media">
              {d2cCategoryBanner.video_url ? (
                <SafeVideoBanner
                  src={d2cCategoryBanner.video_url}
                  poster={d2cCategoryBanner.desktop_image || '/products/image-14.jpg'}
                  alt={d2cCategoryBanner.alt_text || d2cCategoryBanner.title}
                />
              ) : (
                <img
                  src={d2cCategoryBanner.desktop_image}
                  alt={d2cCategoryBanner.alt_text || d2cCategoryBanner.title}
                  style={{ objectPosition: d2cCategoryBanner.image_position || 'center' }}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* LIVE ADMIN-MANAGED D2C PROMOTIONAL BANNER (d2c_promo_strip) */}
      {d2cPromoBanner && (
        <section
          data-placement="d2c_promo_strip"
          className={`live-studio-banner ${
            d2cPromoBanner.desktop_image || d2cPromoBanner.video_url ? 'has-media' : ''
          }`}
          style={{
            background: d2cPromoBanner.bg_color || '#B64B35',
            color: (d2cPromoBanner.bg_color || '').toLowerCase() === '#f8f5ef' ? '#29201D' : '#FFFFFF',
          }}
        >
          <div className="live-studio-copy">
            <h2>{d2cPromoBanner.title}</h2>
            {d2cPromoBanner.subtitle && <p>{d2cPromoBanner.subtitle}</p>}
            {d2cPromoBanner.cta_text && (
              <button
                type="button"
                className="btn light"
                onClick={() => {
                  trackEvent?.('banner_click', 'banner', d2cPromoBanner.id);
                  go(d2cPromoBanner.cta_target || 'Explore');
                }}
              >
                {d2cPromoBanner.cta_text}
              </button>
            )}
          </div>
          {(d2cPromoBanner.video_url || d2cPromoBanner.desktop_image) && (
            <div className="live-studio-media">
              {d2cPromoBanner.video_url ? (
                <SafeVideoBanner
                  src={d2cPromoBanner.video_url}
                  poster={d2cPromoBanner.desktop_image || '/products/belndsy pouch.jpeg'}
                  alt={d2cPromoBanner.alt_text || d2cPromoBanner.title}
                />
              ) : (
                <img
                  src={d2cPromoBanner.desktop_image}
                  alt={d2cPromoBanner.alt_text || d2cPromoBanner.title}
                  style={{ objectPosition: d2cPromoBanner.image_position || 'center' }}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* LIVE ADMIN-MANAGED TRENDING & CAMPAIGN SLOTS (PRIMARY + SECONDARY HIERARCHY) */}
      {(d2cTrendingBanner || d2cCampaignBanner) && (
        <div className="live-promo-pair">
          {[d2cTrendingBanner, d2cCampaignBanner].filter(Boolean).map((bn, idx) => (
            <section
              key={bn.id}
              data-placement={bn.placement}
              className={`live-promo-card ${idx === 0 ? 'is-primary' : 'is-secondary'}`}
              style={{
                background: bn.bg_color || (idx === 0 ? '#3B2820' : '#263C32'),
                color: (bn.bg_color || '').toLowerCase() === '#f8f5ef' ? '#29201D' : '#FFFFFF',
              }}
            >
              <div className="live-promo-copy">
                <h3>{bn.title}</h3>
                {bn.subtitle && <p>{bn.subtitle}</p>}
                {bn.cta_text && (
                  <button
                    type="button"
                    className={`btn ${idx === 0 ? 'light' : 'ghost-dark'} sm`}
                    onClick={() => go(bn.cta_target || 'Explore')}
                  >
                    {bn.cta_text}
                  </button>
                )}
              </div>
              {bn.desktop_image && (
                <img src={bn.desktop_image} alt={bn.title} className="live-promo-thumb" />
              )}
            </section>
          ))}
        </div>
      )}

      {/* 3. BESTSELLERS */}
      <section className="home-section home-band-grain" aria-label="Bestsellers">
        <div className="section-head">
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <AnimatedIcon src="/animated icon/reward.mp4" size={28} active />
              <span>Bestsellers</span>
            </h2>
          </div>
          <button type="button" className="text-link" onClick={() => go('Explore')}>
            View all products
          </button>
        </div>
        <ProductShelf
          items={bestsellers}
          add={add}
          saved={saved}
          toggleSave={toggleSave}
          onOpen={onOpenProduct}
        />
      </section>

      {/* 4. BANNER 1 — NOT JUST A SPICE, YOUR SIGNATURE BLEND */}
      <section className="home-banner-section" aria-label="Not Just a Spice. Your Signature Blend.">
        <div className="home-banner-video-card is-interactive signature-blend-card">
          <SafeVideoBanner
            src="/home page bar animation/create your blend.mp4"
            poster="/products/belndsy pouch.jpeg"
            alt="Not just a spice, your signature blend"
            className="home-banner-video ratio-create-blend"
          />
          <div className="signature-blend-overlay">
            <span className="eyebrow" style={{ color: 'var(--turmeric-gold)' }}>CUSTOM BLEND LAB</span>
            <h2>Not Just a Spice. Your Signature Blend.</h2>
            <p>Combine whole spices and stone-milled powders by exact gram weight in our 3D Blend Lab.</p>
            <button type="button" className="btn primary" onClick={() => go('Blend Lab')}>
              Open Blend Lab <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {/* CREATED FOR EVERY KIND OF KITCHEN — 4 EQUAL-HEIGHT CARDS */}
      <section className="home-section" aria-label="Created for Every Kind of Kitchen">
        <div className="section-head">
          <div>
            <h2>Created for Every Kind of Kitchen</h2>
            <p className="section-sub">Curated spice essentials tailored to how you cook every day.</p>
          </div>
        </div>
        <div className="kitchen-four-grid">
          {[
            {
              title: 'Everyday Home Cooking',
              desc: 'Warm turmeric, cumin and red chilli staples for daily meals.',
              image: '/products/cumin powder.png',
              tone: 'kitchen-red',
              kind: 'Ground Spices',
            },
            {
              title: 'Traditional Indian Kitchens',
              desc: 'Slow-roasted heritage garam masala and coastal blends.',
              image: '/products/garam masala.png',
              tone: 'kitchen-green',
              kind: 'Signature Masalas',
            },
            {
              title: 'Quick & Easy Cooking',
              desc: 'Balanced one-spoon South Indian and weekday mixes.',
              image: '/products/rasam powder.png',
              tone: 'kitchen-yellow',
              kind: 'South Indian Blends',
            },
            {
              title: 'Experimental & Global Flavours',
              desc: 'Whole peppercorns, cardamom and aromatic seasonings.',
              image: '/products/image-14.jpg',
              tone: 'kitchen-terracotta',
              kind: 'Seasonings',
            },
          ].map((box) => (
            <button
              type="button"
              key={box.title}
              className={`kitchen-card ${box.tone}`}
              onClick={() => onSelectCategory(box.kind)}
            >
              <div className="kitchen-card-copy">
                <h3>{box.title}</h3>
                <p>{box.desc}</p>
              </div>
              <img src={box.image} alt={box.title} loading="lazy" />
              <span className="kitchen-card-cta">
                Explore <ArrowRight size={13} />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* BECOME A BLEND CREATOR */}
      <section className="become-creator-banner has-art" aria-label="Become a Blend Creator">
        <div className="home-creator-art">
          <img
            src="/products/happy-creators-hero.jpg"
            alt="Happy Creators — Join us"
            loading="lazy"
            onClick={() => go(isVerifiedCreator ? 'Creator Dashboard' : 'Creator registration')}
          />
        </div>
        <div className="home-creator-footer">
          <div>
            <h2>Your Recipe. Your Signature. Your Blend.</h2>
            <p>
              Turn your love for spices into something people can bring into their kitchens.
              Create, share and sell your signature masalas with Blendsy.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {!isVerifiedCreator ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => go('Creator registration')}
              >
                Register as a Creator
              </button>
            ) : (
              <button
                type="button"
                className="btn primary"
                onClick={() => go('Creator Dashboard')}
              >
                Open Creator Studio
              </button>
            )}
            <button
              type="button"
              className="btn light"
              onClick={() => go('Blend Creators')}
            >
              Explore Blend Creators
            </button>
          </div>
        </div>
      </section>

      {/* 5. VIDEO HERO PAGE */}
      <section className="hero-card home-band-herb" aria-label="Blendsy kitchen film">
        <div className="hero-copy">
          <h2>
            A little more flavour,
            <br />
            <em>every day.</em>
          </h2>
          <p>
            Discover thoughtfully sourced spices, heritage regional masalas, and an interactive 3D
            Blend Lab made for curious kitchens.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary" onClick={() => go('Blend Lab')}>
              Enter Blend Lab
            </button>
            <button type="button" className="btn ghost-dark" onClick={() => go('Explore')}>
              Explore flavours
            </button>
          </div>
        </div>
        <div className="hero-visual">
          <SafeVideoBanner
            src="/home page bar animation/blensy video.mp4"
            poster="/products/image-10.jpg"
            alt="Blendsy product reveal film"
            className="hero-video"
          />
        </div>
      </section>

      {/* 6. BLENDSY STORIES & BLENDIO */}
      <section className="home-section" aria-label="Blendsy Stories and Blendio">
        <div className="section-head">
          <div>
            <h2>Blendsy Stories &amp; Blendio</h2>
            <p className="section-sub">Short kitchen reels and origin moments from Blendsy creators.</p>
          </div>
          <button type="button" className="text-link" onClick={() => go('Blendio')}>
            Open Blendio
          </button>
        </div>
        <div className="stories-strip">
          {reelsData.slice(0, 4).map((r) => (
            <button
              type="button"
              key={r.id}
              className="story-card"
              onClick={() => onOpenReel(r.id)}
            >
              <div className="story-media">
                {r.type === 'video' ? (
                  <>
                    <video
                      src={encodeURI(r.src)}
                      poster={r.poster || '/products/image-9.jpg'}
                      muted
                      loop
                      playsInline
                      preload="metadata"
                    />
                    <span className="story-play-pill" aria-hidden="true">
                      <Play size={14} fill="currentColor" />
                    </span>
                  </>
                ) : (
                  <img src={r.src} alt={r.caption} loading="eager" />
                )}
                <span className="story-badge">
                  {r.type === 'video' ? 'REEL' : 'STORY'}
                </span>
              </div>
              <div className="story-copy">
                <b>@{r.creator}</b>
                <p>{r.caption}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* LIVE ADMIN-MANAGED D2C EDITORIAL BANNER (d2c_editorial) */}
      {d2cEditorialBanner && (
        <section
          data-placement="d2c_editorial"
          className={`live-studio-banner ${
            d2cEditorialBanner.desktop_image || d2cEditorialBanner.video_url ? 'has-media' : ''
          }`}
          style={{
            background: d2cEditorialBanner.bg_color || '#633D2D',
            color: (d2cEditorialBanner.bg_color || '').toLowerCase() === '#f8f5ef' ? '#29201D' : '#FFFFFF',
          }}
        >
          <div className="live-studio-copy">
            <h2>{d2cEditorialBanner.title}</h2>
            {d2cEditorialBanner.subtitle && <p>{d2cEditorialBanner.subtitle}</p>}
            {d2cEditorialBanner.cta_text && (
              <button
                type="button"
                className="btn light"
                onClick={() => {
                  trackEvent?.('banner_click', 'banner', d2cEditorialBanner.id);
                  go(d2cEditorialBanner.cta_target || 'Fresh Gallery');
                }}
              >
                {d2cEditorialBanner.cta_text}
              </button>
            )}
          </div>
          {(d2cEditorialBanner.video_url || d2cEditorialBanner.desktop_image) && (
            <div className="live-studio-media">
              {d2cEditorialBanner.video_url ? (
                <SafeVideoBanner
                  src={d2cEditorialBanner.video_url}
                  poster={d2cEditorialBanner.desktop_image || '/products/image-11.jpg'}
                  alt={d2cEditorialBanner.alt_text || d2cEditorialBanner.title}
                />
              ) : (
                <img
                  src={d2cEditorialBanner.desktop_image}
                  alt={d2cEditorialBanner.alt_text || d2cEditorialBanner.title}
                  style={{ objectPosition: d2cEditorialBanner.image_position || 'center' }}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* 7. FRESH GALLERY — FARM TO JAR JOURNEY */}
      <section className="home-section" aria-label="Fresh Gallery Farm to Jar">
        <div className="section-head">
          <div>
            <h2>Fresh Gallery · Farm to Jar</h2>
            <p className="section-sub">From Indian spice estates to stone-milled freshness in your kitchen.</p>
          </div>
          <button type="button" className="text-link" onClick={() => go('Fresh Gallery')}>
            View Fresh Gallery
          </button>
        </div>
        <div className="home-fresh-strip" data-testid="home-fresh-gallery">
          {freshGalleryHighlights.map((item) => (
            <button
              type="button"
              key={item.id}
              className="home-fresh-card"
              onClick={() => go('Fresh Gallery')}
            >
              <img src={item.image} alt={item.title} loading="lazy" />
              <div className="home-fresh-caption">
                <span>{item.stage}</span>
                <b>{item.title}</b>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 8. BANNER 2 — NOT JUST A SPICE BOX */}
      <section className="home-banner-section" aria-label="Not Just a Spice Box">
        <div className="home-banner-video-card">
          <SafeVideoBanner
            src="/home page bar animation/not just your spice box.mp4"
            poster="/products/image-12.jpg"
            alt="Not Just a Spice Box — Carefully selected ingredients, custom blending possibilities, personal and business ready"
            className="home-banner-video ratio-spice-box"
          />
        </div>
      </section>

      {/* 9. RECIPES */}
      <section className="home-section" aria-label="Recipes">
        <div className="section-head">
          <div>
            <h2>Recipes &amp; Cooking Inspiration</h2>
          </div>
          <button type="button" className="text-link" onClick={() => go('Recipes')}>
            View all recipes
          </button>
        </div>
        <div className="recipe-grid">
          {recipes.slice(0, 3).map((r) => (
            <article key={r.id} className={`recipe-card palette-${r.palette}`}>
              <div className="recipe-card-img">
                <img src={r.image} alt={r.title} loading="eager" />
                <span className="recipe-tag">{r.tag}</span>
              </div>
              <div className="recipe-card-body">
                <h3>{r.title}</h3>
                <p>{r.subtitle}</p>
                <div className="recipe-meta-row">
                  <span>
                    <Clock3 size={13} /> {r.prepTime}
                  </span>
                  <span>
                    <Utensils size={13} /> {r.difficulty}
                  </span>
                  {r.servings && (
                    <span>
                      <Users size={13} /> {r.servings}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn light sm"
                  onClick={() => onOpenRecipe(r)}
                >
                  View Recipe <ArrowRight size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 9. CUSTOMER EXPERIENCES & FINAL CTA */}
      <section className="testimonials-section" aria-label="Customer experiences">
        <div className="testimonials-box">
          <h2>Kitchen stories, arriving soon.</h2>
          <p>
            Verified customer reviews and kitchen stories will appear here once live order
            feedback is connected.
          </p>
        </div>
      </section>

      <section className="final-cta home-band-espresso" aria-label="Get started with Blendsy">
        <div>
          <h2>Start exploring or build your own blend today.</h2>
        </div>
        <div className="final-cta-actions">
          <button type="button" className="btn primary" onClick={() => go('Explore')}>
            Explore Products
          </button>
          <button type="button" className="btn light" onClick={() => go('Blend Lab')}>
            Create a Blend
          </button>
          <button type="button" className="btn ghost-dark" onClick={() => go('Help & support')}>
            Business Enquiry
          </button>
        </div>
      </section>
    </div>
  );
}
