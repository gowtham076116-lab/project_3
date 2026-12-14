import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock3,
  FlaskConical,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Utensils,
} from 'lucide-react';
import { purchasableProducts, recipes } from '../data/catalog';
import { Empty, Field, MobileTopTabs, PageIntro } from './SharedUI';
import { MySubscriptionsPanel, SubscribeProductModal } from './SubscriptionsModule';

const daysUntil = (dateStr) => {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
};

export function MyPantryPage({
  pantry,
  setPantry,
  add,
  onOpenRecipe,
  goStudio,
  go,
  setToast,
  user,
  onRequireAuth,
  liveProducts,
  onRefreshNotifications,
}) {
  const catalogSource = liveProducts && liveProducts.length > 0 ? liveProducts : purchasableProducts;
  const [pantryView, setPantryView] = useState('pantry'); // 'pantry' | 'subscriptions'
  const [subsRefreshKey, setSubsRefreshKey] = useState(0);
  const [subscribeTarget, setSubscribeTarget] = useState(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState(() => catalogSource[0]?.name || purchasableProducts[0].name);
  const [newQty, setNewQty] = useState('100');
  const [newUnit, setNewUnit] = useState('g');
  const [newExpiry, setNewExpiry] = useState('2027-06-01');

  useEffect(() => {
    if (catalogSource.length > 0 && !catalogSource.some((p) => p.name === newName)) {
      setNewName(catalogSource[0].name);
    }
  }, [catalogSource, newName]);

  const persist = (next) => {
    setPantry(next);
    localStorage.setItem('blendsy-pantry', JSON.stringify(next));
    if (user?.id) {
      localStorage.setItem(`blendsy-pantry-${user.id}`, JSON.stringify(next));
    }
  };

  const getStatus = (item) => {
    if (Number(item.qty) <= 0) return 'Finished';
    const d = daysUntil(item.expiresAt);
    if (d !== null && d <= 45) return 'Expiring Soon';
    if (Number(item.qty) <= 25) return 'Low Stock';
    return 'In Stock';
  };

  const summary = useMemo(() => {
    const low = pantry.filter((i) => Number(i.qty) > 0 && Number(i.qty) <= 25).length;
    const expiring = pantry.filter((i) => {
      const d = daysUntil(i.expiresAt);
      return d !== null && d <= 45;
    }).length;
    return { total: pantry.length, low, expiring };
  }, [pantry]);

  const filtered = useMemo(() => {
    return pantry.filter((item) => {
      const st = getStatus(item);
      const filterOk =
        filter === 'All' ||
        (filter === 'Low Stock' && st === 'Low Stock') ||
        (filter === 'Expiring Soon' && st === 'Expiring Soon') ||
        (filter === 'Frequently Used' && (item.usageCount || 0) >= 8) ||
        item.category === filter;
      const qOk = `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase());
      return filterOk && qOk;
    });
  }, [filter, pantry, search]);

  const suggestedRecipes = useMemo(() => {
    const names = pantry.filter((p) => Number(p.qty) > 0).map((p) => p.name.toLowerCase());
    return recipes.filter((r) =>
      r.ingredients.some((ing) => names.some((n) => ing.toLowerCase().includes(n.split(' ')[0])))
    );
  }, [pantry]);

  const addIngredient = (e) => {
    e.preventDefault();
    const matched = catalogSource.find((p) => p.name === newName);
    const entry = {
      id: 'pantry-' + Date.now(),
      productId: matched?.id || null,
      name: newName,
      category: matched?.kind || 'Custom',
      image: matched?.image || '/products/belndsy_jar-removebg-preview.png',
      qty: Math.max(1, Number(newQty) || 50),
      unit: newUnit,
      addedAt: new Date().toISOString().slice(0, 10),
      expiresAt: newExpiry,
      usageCount: 1,
      isSample: false,
    };
    persist([entry, ...pantry]);
    setAdding(false);
    setToast(`${entry.name} added to your pantry.`);
  };

  const adjustQty = (id, delta) => {
    persist(
      pantry.map((it) =>
        it.id === id
          ? {
            ...it,
            qty: Math.max(0, Number(it.qty) + delta),
            usageCount: delta < 0 ? (it.usageCount || 0) + 1 : it.usageCount || 0,
          }
          : it
      )
    );
  };

  const markFinished = (id) => {
    persist(pantry.map((it) => (it.id === id ? { ...it, qty: 0 } : it)));
    setToast('Marked as finished — ready to restock.');
  };

  const restockToCart = (item) => {
    const prod =
      catalogSource.find(
        (p) =>
          (item.productId !== null && item.productId !== undefined && String(p.id) === String(item.productId)) ||
          p.name.toLowerCase() === String(item.name || '').toLowerCase()
      ) || {
        id: item.productId || item.id,
        name: item.name,
        kind: item.category,
        unit: '100 g',
        image: item.image,
        price: 179,
      };
    add(prod, 1);
  };

  const removeItem = (id) => {
    persist(pantry.filter((it) => it.id !== id));
    setToast('Removed from pantry.');
  };

  const hasSampleItems = pantry.some((p) => p.isSample);

  return (
    <>
      {go && (
        <MobileTopTabs
          className="mobile-only-tabs"
          tabs={[
            { id: 'My Pantry', label: 'Ingredients' },
            { id: 'My Blend', label: 'Saved Blends' },
            { id: 'My Orders', label: 'Orders' },
            { id: 'My Wishlist', label: 'Wishlist' },
          ]}
          active="My Pantry"
          onSelect={(id) => go(id)}
          ariaLabel="Pantry sections"
        />
      )}
      <PageIntro
        eyebrow="DIGITAL SPICE CABINET"
        title="My Pantry"
        desc="Track your spices, subscribe for automated fresh-milled replenishments, and discover recipes you can cook right now."
        action={
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn ${pantryView === 'pantry' ? 'primary' : 'light'}`}
              onClick={() => setPantryView('pantry')}
            >
              <Package size={16} /> Pantry Cabinet
            </button>
            <button
              type="button"
              className={`btn ${pantryView === 'subscriptions' ? 'primary' : 'light'}`}
              onClick={() => setPantryView('subscriptions')}
            >
              <RefreshCw size={16} /> My Subscriptions
            </button>
            {pantryView === 'pantry' && (
              <button type="button" className="btn light" onClick={() => setAdding((a) => !a)}>
                <Plus size={16} /> Add ingredient
              </button>
            )}
            <button type="button" className="btn light" onClick={goStudio}>
              <FlaskConical size={16} /> Pantry to Blend Studio
            </button>
          </div>
        }
      />

      {pantryView === 'subscriptions' ? (
        <MySubscriptionsPanel
          user={user}
          refreshKey={subsRefreshKey}
          setToast={setToast}
          onRequireAuth={onRequireAuth}
          onOpenSubscribePicker={() => {
            const firstProd = (liveProducts && liveProducts[0]) || purchasableProducts[0];
            setSubscribeTarget(firstProd);
          }}
        />
      ) : (
        <>

          {hasSampleItems && (
            <div className="security-banner">
              <Package size={18} />
              <span>
                Sample starter pantry shown for demonstration. Add, edit, or remove ingredients to
                build your real kitchen inventory.
              </span>
            </div>
          )}

          {/* Pantry Health Summary */}
          <div className="metric-grid">
            <div className="metric-card tone-cardamom">
              <span>Total ingredients</span>
              <b className="num-tabular">{summary.total}</b>
            </div>
            <div className="metric-card tone-saffron">
              <span>Low stock (≤25 g)</span>
              <b className="num-tabular">{summary.low}</b>
            </div>
            <div className="metric-card tone-sumac">
              <span>Expiring soon</span>
              <b className="num-tabular">{summary.expiring}</b>
            </div>
            <div className="metric-card tone-juniper">
              <span>Recipes ready to cook</span>
              <b className="num-tabular">{suggestedRecipes.length}</b>
            </div>
          </div>

          {adding && (
            <form className="form-card" style={{ marginBottom: 24 }} onSubmit={addIngredient}>
              <div className="form-grid">
                <div className="field">
                  <label>Spice / Ingredient</label>
                  <select value={newName} onChange={(e) => setNewName(e.target.value)}>
                    {catalogSource.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Field label="Quantity" type="number" value={newQty} onChange={setNewQty} />
                <div className="field">
                  <label>Unit</label>
                  <select value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>
                    <option value="g">g (grams)</option>
                    <option value="kg">kg</option>
                    <option value="jars">jars</option>
                  </select>
                </div>
                <Field label="Expiry date" type="date" value={newExpiry} onChange={setNewExpiry} />
              </div>
              <button type="submit" className="btn primary">
                <Check size={16} /> Save to pantry
              </button>
            </form>
          )}

          {/* Search & Filters */}
          <div className="catalog-tools">
            <div className="searchbox">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search your spice pantry..."
                aria-label="Search pantry"
              />
            </div>
            <div className="chips">
              {[
                'All',
                'Ground Spices',
                'Whole Spices',
                'Signature Masalas',
                'Low Stock',
                'Expiring Soon',
                'Frequently Used',
              ].map((f) => (
                <button
                  type="button"
                  key={f}
                  className={filter === f ? 'chip active' : 'chip'}
                  onClick={() => setFilter(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <Empty
              title="No pantry items match this filter"
              desc="Add a spice or reset your search filters."
              action="Show all pantry items"
              onAction={() => {
                setFilter('All');
                setSearch('');
              }}
            />
          ) : (
            <div className="pantry-grid">
              {filtered.map((item) => {
                const st = getStatus(item);
                return (
                  <article className="pantry-card" key={item.id}>
                    <div className="pantry-card-top">
                      <img src={item.image} alt={item.name} className="pantry-thumb" />
                      <div>
                        <span className={`pantry-status status-${st.toLowerCase().replace(/\s+/g, '-')}`}>
                          {st}
                        </span>
                        <h3>{item.name}</h3>
                        <span className="muted tiny">{item.category}</span>
                      </div>
                    </div>
                    <div className="pantry-meta num-tabular">
                      <span>
                        Qty: <b>{item.qty} {item.unit}</b>
                      </span>
                      <span>Added: {item.addedAt}</span>
                      {item.expiresAt && <span>Exp: {item.expiresAt}</span>}
                    </div>
                    <div className="pantry-controls">
                      <div className="qty-control">
                        <button
                          type="button"
                          aria-label={`Use 10 ${item.unit} of ${item.name}`}
                          onClick={() => adjustQty(item.id, -10)}
                        >
                          <Minus size={14} />
                        </button>
                        <b className="num-tabular">{item.qty}</b>
                        <button
                          type="button"
                          aria-label={`Add 10 ${item.unit} of ${item.name}`}
                          onClick={() => adjustQty(item.id, 10)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn light sm"
                        onClick={() => restockToCart(item)}
                      >
                        <ShoppingBag size={13} /> Restock
                      </button>
                      <button
                        type="button"
                        className="btn primary sm"
                        onClick={() => {
                          const catalog = liveProducts && liveProducts.length > 0 ? liveProducts : purchasableProducts;
                          const match = catalog.find((p) => p.id === item.productId || p.name.toLowerCase() === item.name.toLowerCase()) || {
                            id: item.productId || 1,
                            name: item.name,
                            price: 199,
                            image: item.image,
                          };
                          setSubscribeTarget(match);
                        }}
                      >
                        <RefreshCw size={13} /> Subscribe
                      </button>
                      {Number(item.qty) > 0 && (
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => markFinished(item.id)}
                        >
                          Finished
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* What Can I Cook? */}
          {suggestedRecipes.length > 0 && (
            <section className="pantry-cook-section">
              <div className="section-head">
                <div>
                  <span className="eyebrow">WHAT CAN I COOK?</span>
                  <h2>Recipes using your pantry spices</h2>
                </div>
              </div>
              <div className="recipe-grid">
                {suggestedRecipes.slice(0, 3).map((r) => (
                  <article key={r.id} className="recipe-card">
                    <div className="recipe-card-img">
                      <img src={r.image} alt={r.title} loading="lazy" />
                      <span className="recipe-tag">{r.tag}</span>
                    </div>
                    <div className="recipe-card-body">
                      <h3>{r.title}</h3>
                      <div className="recipe-meta-row num-tabular">
                        <span>
                          <Clock3 size={13} /> {r.cookTime}
                        </span>
                        <span>
                          <Utensils size={13} /> {r.difficulty}
                        </span>
                      </div>
                      <button type="button" className="text-link" onClick={() => onOpenRecipe(r)}>
                        Open recipe
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {subscribeTarget && (
        <SubscribeProductModal
          product={subscribeTarget}
          user={user}
          onClose={() => setSubscribeTarget(null)}
          onCreated={() => {
            setPantryView('subscriptions');
            setSubsRefreshKey((k) => k + 1);
            onRefreshNotifications?.();
          }}
          setToast={setToast}
          onRequireAuth={onRequireAuth}
        />
      )}
    </>
  );
}
