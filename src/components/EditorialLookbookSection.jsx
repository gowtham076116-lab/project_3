import React, { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, ChefHat, Film, Plus, ShoppingBag, Sparkles, X } from 'lucide-react';
import { editorialStories as staticEditorialStories, money } from '../data/catalog';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';

const CATEGORIES = [
  'All',
  'Spice Stories',
  'Flavour of the Month',
  'The Art of Blending',
  'Regional Flavours',
  'Recipe Editorials',
  'Behind the Blend',
  'Seasonal Collections',
];

export function EditorialLookbookSection({ onOpenProduct, add, setToast, liveProducts = [] }) {
  const [stories, setStories] = useState([]);
  const [activeCat, setActiveCat] = useState('All');
  const [selectedStory, setSelectedStory] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const resolveRelated = (idsOrProducts) => {
      if (!Array.isArray(idsOrProducts)) return [];
      return idsOrProducts
        .map((item) => {
          if (item && typeof item === 'object') {
            const live = liveProducts.find(
              (lp) => String(lp.id) === String(item.id) || lp.name.toLowerCase() === String(item.name || '').toLowerCase()
            );
            return live || item;
          }
          return liveProducts.find((lp) => String(lp.id) === String(item)) || null;
        })
        .filter(Boolean);
    };

    const load = async () => {
      if (isSupabaseConfigured() && supabase) {
        try {
          const { data, error } = await supabase
            .from('editorial_stories')
            .select('*')
            .eq('status', 'published')
            .order('created_at', { ascending: false })
            .limit(24);
          if (!error && Array.isArray(data) && data.length > 0) {
            if (!active) return;
            setStories(
              data.map((row) => ({
                id: row.id,
                slug: row.slug || String(row.id),
                category: row.category || 'Spice Stories',
                title: row.title,
                intro: row.intro || row.excerpt || '',
                body: row.body || row.content || '',
                coverImage: row.cover_image_url || row.cover_image || '/products/garam masala.png',
                featuredIngredients: Array.isArray(row.featured_ingredients) ? row.featured_ingredients : [],
                collectionCta: row.collection_cta || 'Shop This Collection',
                relatedProducts: resolveRelated(row.related_product_ids || row.related_products),
              }))
            );
            setLoading(false);
            return;
          }
        } catch {
          // Fall through to local API / static fallback
        }
      }
      if (!isSupabaseConfigured()) {
        try {
          const res = await fetch('/api/editorial');
          if (res.ok) {
            const d = await res.json();
            if (active && Array.isArray(d?.stories) && d.stories.length > 0) {
              setStories(
                d.stories.map((s) => ({
                  ...s,
                  relatedProducts: resolveRelated(s.relatedProducts),
                }))
              );
              setLoading(false);
              return;
            }
          }
        } catch {
          // Fallback below
        }
      }
      if (active) {
        setStories(
          (staticEditorialStories || []).map((s, idx) => ({
            id: s.id || `ed-${idx + 1}`,
            slug: s.slug || `story-${idx + 1}`,
            category: s.category || 'Spice Stories',
            title: s.title,
            intro: s.summary || s.intro || '',
            body: s.body || s.summary || '',
            coverImage: s.image || '/products/garam masala.png',
            featuredIngredients: s.ingredients || [],
            collectionCta: 'Shop This Collection',
            relatedProducts: resolveRelated(s.productIds || []),
          }))
        );
        setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [liveProducts]);

  const visible = stories.filter((s) => activeCat === 'All' || s.category === activeCat);

  const shopCollection = (story) => {
    const prods = story.relatedProducts || [];
    if (prods.length === 0) {
      setToast?.('No linked products in this story yet.');
      return;
    }
    prods.forEach((p) => add?.(p, 1));
    setToast?.(`Added ${prods.length} product(s) from "${story.title}" to your cart!`);
    setSelectedStory(null);
  };

  return (
    <section aria-label="Editorial Lookbook" style={{ marginTop: 12 }}>
      <div className="section-head editorial-divider">
        <div>
          <span className="eyebrow">EDITORIAL LOOKBOOK · INTERACTIVE DISCOVERY</span>
          <h2>Spice Stories, Craft & Seasonal Collections</h2>
        </div>
      </div>

      {/* 7 Editorial Category Filters */}
      <div className="chips" style={{ marginBottom: 20 }}>
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={activeCat === cat ? 'chip active' : 'chip'}
            onClick={() => setActiveCat(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="form-card" style={{ textAlign: 'center', padding: 28 }}>Loading editorial stories...</div>
      ) : visible.length === 0 ? (
        <div className="form-card" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted">No published editorial stories in &ldquo;{activeCat}&rdquo; yet.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
          {visible.map((s) => (
            <article
              key={s.id}
              data-testid={`editorial-card-${s.slug}`}
              style={{
                background: '#fff',
                border: '1px solid #ece3d6',
                borderRadius: 16,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 4px 16px rgba(41,32,29,0.04)',
              }}
            >
              <div
                style={{ position: 'relative', height: 200, cursor: 'pointer', overflow: 'hidden', background: '#f5eee5' }}
                onClick={() => setSelectedStory(s)}
              >
                <img
                  src={s.coverImage || '/products/garam masala.png'}
                  alt={s.title}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    top: 12,
                    left: 12,
                    background: 'rgba(41,32,29,0.84)',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: 999,
                  }}
                >
                  {s.category}
                </span>
              </div>
              <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                <h3 style={{ margin: 0, fontSize: 18, lineHeight: 1.3, cursor: 'pointer' }} onClick={() => setSelectedStory(s)}>
                  {s.title}
                </h3>
                <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>{s.intro}</p>
                {s.featuredIngredients?.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {s.featuredIngredients.slice(0, 3).map((ing) => (
                      <span key={ing} style={{ fontSize: 11, background: '#faf5ee', border: '1px solid #eadfd1', color: '#5c4638', padding: '2px 8px', borderRadius: 999 }}>
                        {ing}
                      </span>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn light sm" onClick={() => setSelectedStory(s)}>
                    <BookOpen size={13} /> Read Story
                  </button>
                  {s.relatedProducts?.length > 0 && (
                    <button type="button" className="btn primary sm" onClick={() => shopCollection(s)}>
                      <ShoppingBag size={13} /> {s.collectionCta || 'Shop This Collection'} ({s.relatedProducts.length})
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Interactive Story Reader Modal */}
      {selectedStory && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(30, 18, 12, 0.62)',
            zIndex: 95,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setSelectedStory(null)}
        >
          <div
            style={{
              background: '#fffaf4',
              borderRadius: 18,
              width: '100%',
              maxWidth: 820,
              maxHeight: '90vh',
              overflowY: 'auto',
              border: '1px solid #e6dacb',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ position: 'relative', height: 260, background: '#29201D' }}>
              <img
                src={selectedStory.coverImage || '/products/garam masala.png'}
                alt={selectedStory.title}
                style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.9 }}
              />
              <button
                type="button"
                onClick={() => setSelectedStory(null)}
                aria-label="Close story"
                style={{
                  position: 'absolute',
                  top: 14,
                  right: 14,
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  border: 0,
                  background: 'rgba(255,255,255,0.92)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={18} />
              </button>
              <span style={{ position: 'absolute', bottom: 14, left: 20, background: '#B64B35', color: '#fff', fontSize: 11.5, fontWeight: 700, padding: '4px 12px', borderRadius: 999 }}>
                {selectedStory.category}
              </span>
            </div>

            <div style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h2 style={{ margin: '0 0 8px', fontSize: 24 }}>{selectedStory.title}</h2>
                <p style={{ margin: 0, fontSize: 15, color: '#5c4638', fontWeight: 500 }}>{selectedStory.intro}</p>
              </div>

              <div style={{ fontSize: 14.5, lineHeight: 1.75, color: '#2b1d14', whiteSpace: 'pre-line' }}>
                {selectedStory.content}
              </div>

              {selectedStory.videoUrl && (
                <div style={{ borderRadius: 12, overflow: 'hidden', background: '#1c1410', padding: 12, color: '#fff', fontSize: 13 }}>
                  <Film size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                  Featured Video: <a href={selectedStory.videoUrl} target="_blank" rel="noreferrer" style={{ color: '#f3c59f' }}>{selectedStory.videoUrl}</a>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                {selectedStory.featuredIngredients?.length > 0 && (
                  <div style={{ background: '#fff', padding: 14, borderRadius: 12, border: '1px solid #eadfd1' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#9e331f', marginBottom: 8 }}>
                      <Sparkles size={13} style={{ verticalAlign: -2 }} /> FEATURED INGREDIENTS
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {selectedStory.featuredIngredients.map((ing) => (
                        <span key={ing} className="pill-badge">{ing}</span>
                      ))}
                    </div>
                  </div>
                )}
                {selectedStory.relatedRecipes?.length > 0 && (
                  <div style={{ background: '#fff', padding: 14, borderRadius: 12, border: '1px solid #eadfd1' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#9e331f', marginBottom: 8 }}>
                      <ChefHat size={13} style={{ verticalAlign: -2 }} /> RELATED RECIPES
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {selectedStory.relatedRecipes.map((rec) => (
                        <span key={rec} className="pill-badge">{rec}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Linked Live Catalogue Products */}
              {selectedStory.relatedProducts?.length > 0 && (
                <div style={{ borderTop: '1px solid #eadfd1', paddingTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                    <h3 style={{ margin: 0, fontSize: 17 }}>Featured Products in This Story</h3>
                    <button type="button" className="btn primary sm" onClick={() => shopCollection(selectedStory)}>
                      <ShoppingBag size={14} /> {selectedStory.collectionCta || 'Shop This Collection'}
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
                    {selectedStory.relatedProducts.map((p) => (
                      <div key={p.id} style={{ background: '#fff', border: '1px solid #eadfd1', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <img
                          src={p.image || '/products/garam masala.png'}
                          alt={p.name}
                          style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 8, cursor: 'pointer' }}
                          onClick={() => {
                            setSelectedStory(null);
                            onOpenProduct?.(p);
                          }}
                        />
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</div>
                        <div style={{ fontSize: 12.5, color: '#5c4638' }}>{p.unit} · <strong>{money(p.price)}</strong></div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                          <button type="button" className="btn primary sm" style={{ flex: 1 }} onClick={() => add?.(p, 1)}>
                            <Plus size={13} /> Add
                          </button>
                          <button
                            type="button"
                            className="btn light sm"
                            onClick={() => {
                              setSelectedStory(null);
                              onOpenProduct?.(p);
                            }}
                          >
                            View <ArrowRight size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
