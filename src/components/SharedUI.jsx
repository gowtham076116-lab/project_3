import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Heart,
  Plus,
  X,
} from 'lucide-react';
import { money } from '../data/catalog';
import { resolveMediaUrl } from '../lib/storagePaths';

export function Logo() {
  return (
    <div className="logo">
      <img src="/products/blendsy-logo.png" alt="Blendsy" />
    </div>
  );
}

export function AnimatedIcon({ src, fallback: Fallback, size = 24 }) {
  const slotRef = useRef(null);
  const vidRef = useRef(null);
  const [inView, setInView] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = slotRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        if (visible) {
          setInView(true);
          vidRef.current?.play?.().catch(() => {});
        } else if (vidRef.current && !vidRef.current.paused) {
          vidRef.current.pause();
        }
      },
      { rootMargin: '60px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [src]);

  useEffect(() => {
    setFailed(false);
    setReady(false);
    if (!inView) return;
    const v = vidRef.current;
    if (!v) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      v.pause();
      return;
    }
    v.play?.().catch(() => {});
  }, [src, inView]);

  if (!src || failed) return Fallback ? <Fallback size={Math.min(size, 22)} /> : null;
  const isVideo = src.toLowerCase().endsWith('.mp4');
  if (isVideo) {
    return (
      <span
        ref={slotRef}
        className="anim-icon-slot"
        style={{ width: size, height: size, display: 'inline-grid', placeItems: 'center', position: 'relative', flex: 'none' }}
      >
        {!ready && Fallback ? <Fallback size={Math.min(size, 20)} /> : null}
        {inView && (
          <video
            ref={vidRef}
            className="anim-icon"
            src={encodeURI(src)}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden="true"
            onLoadedData={() => setReady(true)}
            onError={() => setFailed(true)}
            style={{
              width: size,
              height: size,
              pointerEvents: 'none',
              background: 'transparent',
              position: ready ? 'static' : 'absolute',
              opacity: ready ? 1 : 0,
            }}
          />
        )}
      </span>
    );
  }
  return (
    <img
      className="anim-icon"
      src={encodeURI(src)}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
    />
  );
}

export function PageIntro({ title, desc, action }) {
  return (
    <div className="page-intro">
      <div className="page-intro-copy">
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {action && <div className="page-intro-action">{action}</div>}
    </div>
  );
}

export function ProductArt({ product }) {
  const imageSrc = resolveMediaUrl(product?.image || product?.primary_image_url);
  if (imageSrc) {
    return (
      <img
        className="product-art-image"
        src={imageSrc}
        alt={product.name}
        loading="lazy"
        decoding="async"
      />
    );
  }
  return (
    <div className="product-art" style={{ '--jar': product?.color || '#6E432C' }}>
      <div className="jar-lid" />
      <div className="jar-body">
        <span>BLENDSY</span>
        <b>{(product?.name || 'Custom Blend').split(' ').slice(0, 2).join('\n').toUpperCase()}</b>
        <i>{product?.emoji || '✺'}</i>
      </div>
    </div>
  );
}

export function ProductGrid({ items, add, saved, toggleSave, b2b, onOpen, onBuyNow }) {
  return (
    <div className="product-grid">
      {items.map((p) => {
        const isSaved = saved.some((s) => s === p.id || (typeof s === 'object' && s.id === p.id));
        const isPurchasable = p.purchasable !== false;
        return (
          <article className={`product-card palette-${p.palette || 'cacao'}`} key={p.id}>
            <div
              className="product-image product-image-real"
              onClick={() => onOpen?.(p)}
              role={onOpen ? 'button' : undefined}
              tabIndex={onOpen ? 0 : undefined}
              onKeyDown={(e) => {
                if (onOpen && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onOpen(p);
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
                <Heart size={17} fill={isSaved ? 'currentColor' : 'none'} />
              </button>
              <span className="product-kind">{p.kind}</span>
            </div>
            <div className="product-info">
              <div>
                <h3 onClick={() => onOpen?.(p)}>{p.name}</h3>
                <p>{p.note}</p>
              </div>
              <div className="product-meta">
                <span>
                  {p.heat} · {p.unit}
                </span>
                {p.price ? (
                  <b>{money(p.price)}</b>
                ) : (
                  <b className="price-pending">
                    {isPurchasable ? 'Price on request' : 'Editorial'}
                  </b>
                )}
              </div>
              {isPurchasable ? (
                onBuyNow ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button type="button" className="add-btn" onClick={() => add(p)}>
                      <Plus size={15} /> {b2b ? 'Add bulk' : 'Add to cart'}
                    </button>
                    <button
                      type="button"
                      className="btn primary"
                      style={{ minHeight: 40, padding: '8px 10px', justifyContent: 'center', fontSize: 13 }}
                      onClick={() => onBuyNow(p)}
                    >
                      Buy now
                    </button>
                  </div>
                ) : (
                  <button type="button" className="add-btn" onClick={() => add(p)}>
                    <Plus size={15} /> {b2b ? 'Add to bulk basket' : 'Add to cart'}
                  </button>
                )
              ) : (
                <button type="button" className="add-btn subtle" onClick={() => onOpen?.(p)}>
                  View story <ArrowRight size={14} />
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function ProductShelf({ items, add, saved, toggleSave, onOpen }) {
  const rail = useRef(null);
  const drag = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const move = (dir) => {
    if (!rail.current) return;
    const card = rail.current.querySelector('.product-card');
    const amount = card
      ? (card.getBoundingClientRect().width + 18) * 3
      : rail.current.clientWidth * 0.85;
    rail.current.scrollBy({ left: dir * amount, behavior: 'smooth' });
  };

  const down = (e) => {
    if (e.pointerType !== 'mouse' || e.target.closest('button')) return;
    drag.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: rail.current.scrollLeft,
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const motion = (e) => {
    if (!drag.current.active || !rail.current) return;
    const dx = e.clientX - drag.current.startX;
    if (Math.abs(dx) > 4) drag.current.moved = true;
    rail.current.scrollLeft = drag.current.scrollLeft - dx;
  };

  const up = () => {
    drag.current.active = false;
  };

  const open = (p) => {
    if (drag.current.moved) {
      drag.current.moved = false;
      return;
    }
    onOpen(p);
  };

  return (
    <div className="shelf-wrap">
      <button
        type="button"
        className="shelf-arrow shelf-prev"
        aria-label="Scroll products left"
        onClick={() => move(-1)}
      >
        <ChevronLeft />
      </button>
      <div
        className="product-shelf"
        ref={rail}
        onPointerDown={down}
        onPointerMove={motion}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
      >
        {items.map((p) => {
          const isSaved = saved.some((s) => s === p.id || (typeof s === 'object' && s.id === p.id));
          return (
            <article className={`product-card shelf-card palette-${p.palette || 'cacao'}`} key={p.id}>
              <div
                className="product-image product-image-real"
                onClick={() => open(p)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    open(p);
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
                  <Heart size={17} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
                <span className="product-kind">{p.kind}</span>
              </div>
              <div className="product-info">
                <div>
                  <h3 onClick={() => open(p)}>{p.name}</h3>
                  <p>{p.note}</p>
                </div>
                <div className="product-meta">
                  <span>
                    {p.heat} · {p.unit}
                  </span>
                  {p.price ? (
                    <b>{money(p.price)}</b>
                  ) : (
                    <b className="price-pending">See details</b>
                  )}
                </div>
                <button type="button" className="add-btn" onClick={() => add(p)}>
                  <Plus size={15} /> Add to cart
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <button
        type="button"
        className="shelf-arrow shelf-next"
        aria-label="Scroll products right"
        onClick={() => move(1)}
      >
        <ChevronRight />
      </button>
      <div className="shelf-mobile-hint">
        Swipe to explore flavours <ArrowRight size={13} />
      </div>
    </div>
  );
}

export function Empty({ title, desc, action, onAction }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">✳</div>
      <h3>{title}</h3>
      <p>{desc}</p>
      {action && (
        <button type="button" className="btn dark" onClick={onAction}>
          {action} <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}

export function Field({ label, placeholder, value, onChange, type = 'text', error }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label>{label}</label>
      <input
        type={type}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}

export function Metric({ label, value, tone = 'cacao' }) {
  return (
    <div className={`metric-card tone-${tone}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

export function MobileTopTabs({ tabs, active, onSelect, ariaLabel = 'Section tabs', className = '' }) {
  return (
    <div className={`mobile-top-tabs ${className}`} role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => {
        const key = typeof tab === 'string' ? tab : tab.id;
        const label = typeof tab === 'string' ? tab : tab.label;
        const isSelected = active === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isSelected}
            className={`mobile-top-tab ${isSelected ? 'active' : ''}`}
            onClick={() => onSelect(key)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function MobileBottomSheet({ open, onClose, title, children, footer }) {
  const sheetRef = useRef(null);
  const bodyRef = useRef(null);
  const touchRef = useRef({ startY: 0, dragging: false });
  const [dragY, setDragY] = useState(0);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const onTouchStart = (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    if (bodyRef.current && bodyRef.current.scrollTop > 0) return;
    touchRef.current = { startY: t.clientY, dragging: true };
  };

  const onTouchMove = (e) => {
    if (!touchRef.current.dragging) return;
    const t = e.touches?.[0];
    if (!t) return;
    const dy = Math.max(0, t.clientY - touchRef.current.startY);
    if (dy > 4) setDragY(dy);
  };

  const onTouchEnd = () => {
    if (!touchRef.current.dragging) return;
    touchRef.current.dragging = false;
    if (dragY > 72) {
      setDragY(0);
      onClose?.();
    } else {
      setDragY(0);
    }
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Options'}
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        className="mobile-bottom-sheet"
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-header">
          <h3>{title}</h3>
          <button
            type="button"
            className="sheet-close"
            onClick={onClose}
            aria-label={`Close ${title || 'sheet'}`}
          >
            <X size={18} />
          </button>
        </div>
        <div ref={bodyRef} className="sheet-body">
          {children}
        </div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </div>
  );
}
