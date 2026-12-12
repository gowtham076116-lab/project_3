import React, { useMemo, useState } from 'react';
import { Bell, Heart, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { money } from '../data/catalog';
import { Empty, PageIntro } from './SharedUI';

export function WishlistPage({
  wishlist,
  allProducts,
  toggleWishlist,
  add,
  onOpenProduct,
  goExplore,
  setToast,
}) {
  const [sortBy, setSortBy] = useState('recent');
  const [filterBy, setFilterBy] = useState('All');
  const [notifyIds, setNotifyIds] = useState([]);

  const items = useMemo(() => {
    const resolved = wishlist
      .map((id) => allProducts.find((p) => String(p.id) === String(id)))
      .filter(Boolean)
      .filter((p) => {
        if (filterBy === 'In Stock') return p.inStock !== false;
        if (filterBy === 'Creator Blends') return Boolean(p.creatorId);
        return true;
      });
    if (sortBy === 'name') return [...resolved].sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'price') {
      return [...resolved].sort((a, b) => (a.price || 99999) - (b.price || 99999));
    }
    return resolved;
  }, [allProducts, filterBy, sortBy, wishlist]);

  return (
    <>
      <PageIntro
        eyebrow="SAVED FOR YOUR KITCHEN"
        title="My Wishlist"
        desc="Keep track of your favourite spices and creator masalas."
        action={
          <button type="button" className="btn light" onClick={goExplore}>
            Continue shopping
          </button>
        }
      />

      {wishlist.length > 0 && (
        <div className="catalog-tools">
          <div className="tools-top">
            <div className="chips" style={{ marginTop: 0 }}>
              {['All', 'In Stock', 'Creator Blends'].map((f) => (
                <button
                  type="button"
                  key={f}
                  className={filterBy === f ? 'chip active' : 'chip'}
                  onClick={() => setFilterBy(f)}
                >
                  {f}
                </button>
              ))}
            </div>
            <label className="inline-select">
              <span>Sort</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="recent">Recently saved</option>
                <option value="name">Name (A–Z)</option>
                <option value="price">Price (Low → High)</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <Empty
          title="Your wishlist is empty"
          desc="Tap the heart icon on any spice or creator blend to save it here."
          action="Explore flavours"
          onAction={goExplore}
        />
      ) : (
        <div className="product-grid">
          {items.map((p) => {
            const available = p.inStock !== false;
            return (
              <article className="product-card" key={p.id}>
                <div
                  className="product-image product-image-real"
                  onClick={() => onOpenProduct(p)}
                  role="button"
                  tabIndex={0}
                >
                  <img
                    src={p.image}
                    alt={p.name}
                    className="product-art-image"
                    loading="lazy"
                  />
                  <button
                    type="button"
                    className="save-btn saved"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWishlist(p.id);
                    }}
                    aria-label="Remove from wishlist"
                  >
                    <Heart size={17} fill="currentColor" />
                  </button>
                  <span className="product-kind">
                    {available ? 'In Stock' : 'Out of Stock'}
                  </span>
                </div>
                <div className="product-info">
                  {p.creatorName && (
                    <span className="muted tiny">By {p.creatorName}</span>
                  )}
                  <h3 onClick={() => onOpenProduct(p)}>{p.name}</h3>
                  <p>{p.note}</p>
                  <div className="product-meta num-tabular">
                    <span>{p.unit}</span>
                    <b>{p.price ? money(p.price) : 'Price pending'}</b>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                    {available ? (
                      <button
                        type="button"
                        className="add-btn"
                        onClick={() => add(p)}
                      >
                        <ShoppingBag size={14} /> Add to Cart
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn light sm"
                        style={{ flex: 1 }}
                        onClick={() => {
                          setNotifyIds((old) => (old.includes(p.id) ? old : [...old, p.id]));
                          setToast('Restock alert saved locally (Demo).');
                        }}
                      >
                        <Bell size={14} />{' '}
                        {notifyIds.includes(p.id) ? 'Alert set' : 'Notify me'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Remove"
                      onClick={() => toggleWishlist(p.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
