import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Download,
  Edit3,
  EyeOff,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { adminFetch, buildProductPrimaryPath, extractFileExtension, inr, resolveMediaUrl, uploadAdminFile } from './adminApi';

/* ==========================================================================
   1. ADMIN DASHBOARD
   ========================================================================== */
export function AdminDashboard({ navigate, setToast }) {
  const [channel, setChannel] = useState('ALL');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async (ch = channel) => {
    setLoading(true);
    try {
      const res = await adminFetch(`/api/admin/dashboard?channel=${ch}`);
      setData(res);
    } catch (e) {
      setToast(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(channel);
  }, [channel]);

  if (loading && !data) return <div className="admin-panel">Loading live database metrics...</div>;
  if (!data) return <div className="admin-panel">Unable to load dashboard metrics.</div>;

  const { revenue, counts, alerts, bestSellers, recentOrders, recentCustomers, recentB2b, recentActivity } = data;
  const d2cPct = revenue.totalRevenue ? Math.round((revenue.d2cRevenue / revenue.totalRevenue) * 100) : 50;

  return (
    <>
      <div className="admin-toolbar">
        <div>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>Business Command Centre</h2>
          <span style={{ fontSize: 12, color: '#77685e' }}>Live metrics queried directly from Blendsy SQLite database</span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {['ALL', 'D2C', 'B2B'].map((c) => (
            <button
              key={c}
              type="button"
              className={`admin-btn sm ${channel === c ? 'dark' : ''}`}
              onClick={() => setChannel(c)}
            >
              {c === 'ALL' ? 'All Channels' : c}
            </button>
          ))}
        </div>
      </div>

      <div className="admin-kpi-grid">
        <button type="button" className="admin-kpi-card" onClick={() => navigate('/admin/payments')}>
          <span>Total Revenue</span>
          <b>{inr(revenue.totalRevenue)}</b>
          <small>Today: {inr(revenue.todayRevenue)} · Month: {inr(revenue.monthlyRevenue)}</small>
        </button>
        <button type="button" className="admin-kpi-card" onClick={() => navigate('/admin/orders')}>
          <span>Total Orders</span>
          <b>{counts.totalOrders}</b>
          <small>Pending: {counts.pendingOrders} · Delivered: {counts.deliveredOrders}</small>
        </button>
        <button type="button" className="admin-kpi-card" onClick={() => navigate('/admin/customers')}>
          <span>Customers</span>
          <b>{counts.totalCustomers}</b>
          <small>Processing: {counts.processingOrders} · Cancelled: {counts.cancelledOrders}</small>
        </button>
        <button type="button" className="admin-kpi-card" onClick={() => navigate('/admin/b2b')}>
          <span>B2B Accounts</span>
          <b>{counts.totalBusinesses}</b>
          <small>Pending B2B enquiries: {counts.pendingB2bEnquiries}</small>
        </button>
      </div>

      <div className="admin-alerts-row">
        <button type="button" className={`admin-alert-pill ${alerts.lowStockIngredients + alerts.lowStockProducts === 0 ? 'ok' : ''}`} onClick={() => navigate('/admin/inventory')}>
          <AlertTriangle size={14} /> Low stock: {alerts.lowStockIngredients} ingredients · {alerts.lowStockProducts} SKUs
        </button>
        <button type="button" className={`admin-alert-pill ${alerts.pendingB2bKyc === 0 ? 'ok' : ''}`} onClick={() => navigate('/admin/b2b')}>
          Pending B2B KYC: {alerts.pendingB2bKyc}
        </button>
        <button type="button" className={`admin-alert-pill ${alerts.pendingCreators === 0 ? 'ok' : ''}`} onClick={() => navigate('/admin/creators')}>
          Creator Applications: {alerts.pendingCreators}
        </button>
        <button type="button" className={`admin-alert-pill ${alerts.openTickets === 0 ? 'ok' : ''}`} onClick={() => navigate('/admin/support')}>
          Open Support Tickets: {alerts.openTickets}
        </button>
        <button type="button" className={`admin-alert-pill ${alerts.batchesMissingCoa === 0 ? 'ok' : ''}`} onClick={() => navigate('/admin/quality')}>
          Batches Awaiting COA: {alerts.batchesMissingCoa}
        </button>
      </div>

      <div className="admin-grid-2">
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>D2C vs B2B Sales Split</h3>
            <span className="admin-pill">{d2cPct}% D2C / {100 - d2cPct}% B2B</span>
          </div>
          <div className="admin-bar-track" style={{ marginBottom: 12 }}>
            <div style={{ width: `${d2cPct}%`, background: '#a94431' }} />
            <div style={{ width: `${100 - d2cPct}%`, background: '#2f5d62' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span>D2C Revenue: <b>{inr(revenue.d2cRevenue)}</b></span>
            <span>B2B Revenue: <b>{inr(revenue.b2bRevenue)}</b></span>
          </div>
        </div>

        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Best-Selling Products</h3>
            <button type="button" className="admin-btn sm" onClick={() => navigate('/admin/products')}>Manage Catalogue</button>
          </div>
          {bestSellers.length === 0 ? (
            <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No order line items recorded yet.</p>
          ) : (
            bestSellers.map((b) => (
              <div key={b.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0e8dc', fontSize: 13 }}>
                <span><b>{b.name}</b> ({b.units} units)</span>
                <b>{inr(b.revenue)}</b>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="admin-grid-2">
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Recent Orders</h3>
            <button type="button" className="admin-btn sm" onClick={() => navigate('/admin/orders')}>View All</button>
          </div>
          {recentOrders.length === 0 ? (
            <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No orders placed yet.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>
                  {recentOrders.map((o) => (
                    <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate('/admin/orders')}>
                      <td><b>{o.id}</b> <span className="admin-pill">{o.channel}</span></td>
                      <td>{o.customer_name}</td>
                      <td><b>{inr(o.total)}</b></td>
                      <td><span className="admin-pill amber">{o.fulfilment_status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Recent Admin Activity</h3>
            <button type="button" className="admin-btn sm" onClick={() => navigate('/admin/settings')}>Audit Logs</button>
          </div>
          {recentActivity.length === 0 ? (
            <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No admin actions recorded yet.</p>
          ) : (
            recentActivity.slice(0, 6).map((a) => (
              <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: '1px solid #f0e8dc', fontSize: 12.5 }}>
                <span><b>{a.action}</b> · {a.entity_type} #{a.entity_id}</span>
                <span style={{ color: '#8a7b70', whiteSpace: 'nowrap' }}>{a.created_at.slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

/* ==========================================================================
   2. PRODUCT & CATALOGUE MANAGEMENT
   ========================================================================== */
export function AdminProducts({ setToast }) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'PUBLISHED' | 'DISABLED' | 'ARCHIVED'
  const [editing, setEditing] = useState(null);
  const [managing, setManaging] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const res = await adminFetch('/api/admin/products');
    setProducts(res.products || []);
  };

  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing({
      isNew: true,
      name: '',
      sku: `BL-SKU-${Date.now().toString().slice(-4)}`,
      kind: 'Signature Masalas',
      unit: '100 g',
      heat: 'Medium',
      price: '179',
      mrp: '210',
      discountPrice: '',
      wholesalePrice: '540',
      moqKg: '5',
      stockQty: '40',
      minStockLevel: '10',
      origin: 'Malabar, Kerala',
      grade: 'Grade-1 Commercial',
      meshSize: '40-60 mesh',
      moistureSpec: '<= 8.5%',
      note: '',
      image: '/products/garam masala.png',
      bestseller: false,
      featured: false,
      published: true,
    });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const skuKey = editing?.sku || editing?.name || 'product';
      const up = await uploadAdminFile(file, {
        bucket: 'product-images',
        folder: 'products',
        path: buildProductPrimaryPath(skuKey, extractFileExtension(file, 'png')),
      });
      setEditing((prev) => ({ ...prev, image: up.url }));
      setToast('Product image uploaded.');
    } catch (err) {
      setToast(err.message);
    }
  };

  const saveProduct = async (e) => {
    e.preventDefault();
    if (!editing.name.trim() || Number(editing.price) <= 0) {
      setToast('Product name and valid selling price (> 0) are required.');
      return;
    }
    setSaving(true);
    try {
      if (editing.isNew) {
        await adminFetch('/api/admin/products', { method: 'POST', body: editing });
        setToast(`Added "${editing.name}" to database & live catalogue.`);
      } else {
        await adminFetch(`/api/admin/products/${editing.id}`, { method: 'PATCH', body: editing });
        setToast(`Updated "${editing.name}" (₹${editing.price}). Live in Customer Portal.`);
      }
      setEditing(null);
      await load();
    } catch (err) {
      setToast(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (prod) => {
    try {
      await adminFetch(`/api/admin/products/${prod.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      setToast(`Deleted "${prod.name}".`);
      await load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const updateProductVisibility = async (prod, patch, label) => {
    setSaving(true);
    try {
      await adminFetch(`/api/admin/products/${prod.id}`, {
        method: 'PATCH',
        body: patch,
      });
      setManaging(null);
      setToast(`"${prod.name}" ${label}.`);
      await load();
    } catch (err) {
      setToast(err.message || 'Failed to update product status.');
    } finally {
      setSaving(false);
    }
  };

  const categories = ['All', ...new Set(products.map((p) => p.kind))];
  const visible = products.filter((p) => {
    const catOk = catFilter === 'All' || p.kind === catFilter;
    const qOk = `${p.name} ${p.sku} ${p.kind} ${p.origin}`.toLowerCase().includes(search.toLowerCase());
    const isArchived = Boolean(p.archived);
    const isPublished = Boolean(p.published) && !isArchived;
    const isDisabled = !Boolean(p.published) && !isArchived;
    const stOk =
      statusFilter === 'ALL' ||
      (statusFilter === 'PUBLISHED' && isPublished) ||
      (statusFilter === 'DISABLED' && isDisabled) ||
      (statusFilter === 'ARCHIVED' && isArchived);
    return catOk && qOk && stOk;
  });

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-search">
          <Search size={15} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product, SKU, origin..." />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ height: 38, borderRadius: 8, border: '1px solid #d9cec0', padding: '0 10px' }} aria-label="Filter by product status">
            <option value="ALL">All Status</option>
            <option value="PUBLISHED">Published</option>
            <option value="DISABLED">Disabled</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} style={{ height: 38, borderRadius: 8, border: '1px solid #d9cec0', padding: '0 10px' }}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="button" className="admin-btn primary" onClick={openNew}>
            <Plus size={15} /> Add Product
          </button>
        </div>
      </div>

      <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>D2C Price</th>
                <th>Wholesale / MOQ</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <img src={resolveMediaUrl(p.image)} alt={p.name} className="admin-thumb" />
                      <div>
                        <b>{p.name}</b>
                        <div style={{ fontSize: 11, color: '#77685e' }}>{p.sku} · {p.kind} · {p.unit}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <b>{inr(p.price)}</b>
                    {p.mrp ? <div style={{ fontSize: 11, color: '#8a7b70' }}>MRP {inr(p.mrp)}</div> : null}
                  </td>
                  <td>
                    <b>{inr(p.wholesalePrice)}/kg</b>
                    <div style={{ fontSize: 11, color: '#8a7b70' }}>MOQ {p.moqKg} kg</div>
                  </td>
                  <td>
                    <span className={`admin-pill ${p.stockQty <= p.minStockLevel ? 'red' : 'green'}`}>
                      {p.stockQty} units
                    </span>
                  </td>
                  <td>
                    <span className={`admin-pill ${p.archived ? 'red' : p.published ? 'green' : 'amber'}`}>
                      {p.archived ? 'Archived' : p.published ? 'Published' : 'Disabled'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="admin-btn sm" onClick={() => setManaging(p)}>
                        <SlidersHorizontal size={13} /> Manage
                      </button>
                      <button type="button" className="admin-btn sm" onClick={() => setEditing({ ...p, isNew: false })}>
                        <Edit3 size={13} /> Edit
                      </button>
                      <button type="button" className="admin-btn sm danger" onClick={() => setConfirmDelete(p)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {managing && (
        <div className="admin-modal-backdrop" onClick={() => setManaging(null)}>
          <div className="admin-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="admin-panel-head">
              <h3>Manage Product Post</h3>
              <button type="button" className="admin-btn sm" onClick={() => setManaging(null)}><X size={15} /></button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, background: '#f6f2eb', marginBottom: 16 }}>
              <img src={resolveMediaUrl(managing.image)} alt={managing.name} className="admin-thumb" />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{managing.name}</div>
                <div style={{ fontSize: 12, color: '#6b5c53' }}>{managing.sku} · {managing.kind}</div>
              </div>
              <span className={`admin-pill ${managing.archived ? 'red' : managing.published ? 'green' : 'amber'}`}>
                {managing.archived ? 'Archived' : managing.published ? 'Published' : 'Disabled'}
              </span>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ padding: 12, border: '1px solid #e6ddd1', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {managing.published && !managing.archived ? 'Disable Post' : 'Enable & Publish Post'}
                  </div>
                  <div style={{ fontSize: 12, color: '#77685e' }}>
                    {managing.published && !managing.archived
                      ? 'Temporarily hide this product post from the storefront without deleting it.'
                      : 'Make this product post live and visible to customers again.'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`admin-btn sm ${managing.published && !managing.archived ? '' : 'primary'}`}
                  disabled={saving}
                  onClick={() =>
                    managing.published && !managing.archived
                      ? updateProductVisibility(managing, { published: false, archived: false }, 'disabled and hidden from storefront')
                      : updateProductVisibility(managing, { published: true, archived: false }, 'enabled and published to storefront')
                  }
                >
                  <EyeOff size={13} /> {managing.published && !managing.archived ? 'Disable' : 'Enable'}
                </button>
              </div>

              <div style={{ padding: 12, border: '1px solid #e6ddd1', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {managing.archived ? 'Unarchive Post' : 'Archive Post'}
                  </div>
                  <div style={{ fontSize: 12, color: '#77685e' }}>
                    {managing.archived
                      ? 'Restore this archived product post back to your active catalogue.'
                      : 'Archive this product post and remove it from live storefront listings.'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`admin-btn sm ${managing.archived ? 'primary' : 'danger'}`}
                  disabled={saving}
                  onClick={() =>
                    managing.archived
                      ? updateProductVisibility(managing, { archived: false, published: true }, 'unarchived and published')
                      : updateProductVisibility(managing, { archived: true, published: false }, 'archived and removed from storefront')
                  }
                >
                  <Archive size={13} /> {managing.archived ? 'Unarchive' : 'Archive'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="admin-btn" onClick={() => setManaging(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="admin-modal-backdrop" onClick={() => setEditing(null)}>
          <form className="admin-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveProduct}>
            <div className="admin-panel-head">
              <h3>{editing.isNew ? 'Add New Product' : `Edit ${editing.name}`}</h3>
              <button type="button" className="admin-btn sm" onClick={() => setEditing(null)}><X size={15} /></button>
            </div>
            <div className="admin-form-grid">
              <div className="admin-field"><label>Product Name *</label><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></div>
              <div className="admin-field"><label>SKU *</label><input value={editing.sku} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} required /></div>
              <div className="admin-field"><label>Category</label><input value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value })} /></div>
              <div className="admin-field"><label>Pack Unit</label><input value={editing.unit} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} /></div>
              <div className="admin-field"><label>D2C Selling Price (₹) *</label><input type="number" min="1" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} required /></div>
              <div className="admin-field"><label>MRP (₹)</label><input type="number" min="0" value={editing.mrp ?? ''} onChange={(e) => setEditing({ ...editing, mrp: e.target.value })} /></div>
              <div className="admin-field"><label>Wholesale Rate (₹/kg)</label><input type="number" min="1" value={editing.wholesalePrice} onChange={(e) => setEditing({ ...editing, wholesalePrice: e.target.value })} /></div>
              <div className="admin-field"><label>MOQ (kg)</label><input type="number" min="1" value={editing.moqKg} onChange={(e) => setEditing({ ...editing, moqKg: e.target.value })} /></div>
              <div className="admin-field"><label>Available Stock</label><input type="number" min="0" value={editing.stockQty} onChange={(e) => setEditing({ ...editing, stockQty: e.target.value })} /></div>
              <div className="admin-field"><label>Origin</label><input value={editing.origin || ''} onChange={(e) => setEditing({ ...editing, origin: e.target.value })} /></div>
              <div className="admin-field"><label>Grade / Mesh</label><input value={editing.grade || ''} onChange={(e) => setEditing({ ...editing, grade: e.target.value })} /></div>
              <div className="admin-field"><label>Moisture Spec</label><input value={editing.moistureSpec || ''} onChange={(e) => setEditing({ ...editing, moistureSpec: e.target.value })} /></div>
              <div className="admin-field wide">
                <label>Product Image URL or Upload</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input style={{ flex: 1 }} value={editing.image || ''} onChange={(e) => setEditing({ ...editing, image: e.target.value })} />
                  <label className="admin-btn sm"><Upload size={13} /> Upload<input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImageUpload} /></label>
                </div>
              </div>
              <div className="admin-field wide"><label>Description / Tasting Note</label><textarea rows="2" value={editing.note || ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></div>
              <div className="admin-field">
                <label>Pack Variants (comma-separated)</label>
                <input
                  value={Array.isArray(editing.packSizes) ? editing.packSizes.join(', ') : (editing.packSizes || '100 g, 250 g')}
                  onChange={(e) => setEditing({ ...editing, packSizes: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                />
              </div>
              <div className="admin-field">
                <label>SEO Title</label>
                <input value={editing.seoTitle || ''} onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })} placeholder="e.g. Organic Garam Masala 100g | BLENDSY" />
              </div>
              <div className="admin-field wide">
                <label>SEO Meta Description</label>
                <input value={editing.seoDescription || ''} onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })} placeholder="Small-batch stone-milled single-origin Indian spices..." />
              </div>
              <div className="admin-field wide" style={{ flexDirection: 'row', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={Boolean(editing.published)} onChange={(e) => setEditing({ ...editing, published: e.target.checked })} /> Published</label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={Boolean(editing.bestseller)} onChange={(e) => setEditing({ ...editing, bestseller: e.target.checked })} /> Bestseller</label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={Boolean(editing.featured)} onChange={(e) => setEditing({ ...editing, featured: e.target.checked })} /> Featured</label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={Boolean(editing.trending)} onChange={(e) => setEditing({ ...editing, trending: e.target.checked })} /> Trending</label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={Boolean(editing.d2cExclusive)} onChange={(e) => setEditing({ ...editing, d2cExclusive: e.target.checked })} /> D2C Exclusive</label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={Boolean(editing.b2bHighlight)} onChange={(e) => setEditing({ ...editing, b2bHighlight: e.target.checked })} /> B2B Highlight</label>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="admin-btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="admin-btn primary" disabled={saving}><Check size={14} /> {saving ? 'Saving...' : 'Save to Database'}</button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (
        <div className="admin-modal-backdrop" onClick={() => setConfirmDelete(null)}>
          <div className="admin-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Delete {confirmDelete.name}?</h3>
            <p style={{ fontSize: 13, color: '#6b5c53' }}>This permanently removes the product from the database and customer catalogue.</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="admin-btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button type="button" className="admin-btn danger" onClick={() => deleteProduct(confirmDelete)}>Confirm Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ==========================================================================
   3. ORDERS & SHIPPING MANAGEMENT
   ========================================================================== */
const STAGES = ['Order Placed', 'Payment Confirmed', 'Order Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned'];

export function AdminOrders({ shippingFocus = false, setToast, focusOrderId = null, onConsumeFocusOrder }) {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL'); // 'ALL' | 'TODAY' | 'YESTERDAY' | '7D' | 'MONTH' | 'CUSTOM'
  const [customStart, setCustomStart] = useState(() => new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentFilter, setPaymentFilter] = useState('ALL'); // 'ALL' | 'PAID' | 'PENDING' | 'COD' | 'FAILED'
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({});
  const [busyId, setBusyId] = useState('');

  const load = async () => {
    const res = await adminFetch('/api/admin/orders');
    setOrders(res.orders || []);
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!focusOrderId || orders.length === 0) return;
    const match = orders.find((o) => o.id === focusOrderId);
    if (match) {
      openOrder(match);
      onConsumeFocusOrder?.();
    }
  }, [focusOrderId, orders]);

  const toLocalYmd = (isoStr) => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 10);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const now = new Date();
  const todayYmd = toLocalYmd(now.toISOString());
  const yestYmd = toLocalYmd(new Date(now.getTime() - 86400000).toISOString());
  const weekAgoYmd = toLocalYmd(new Date(now.getTime() - 6 * 86400000).toISOString());
  const monthStartYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  const openOrder = (o) => {
    setSelected(o);
    const uiPayStatus =
      o.payment_status === 'Paid'
        ? 'Successful'
        : o.payment_status === 'COD_Pending'
          ? 'COD'
          : o.payment_status || 'Pending';
    setForm({
      fulfilmentStatus: o.fulfilment_status,
      paymentStatus: uiPayStatus,
      courier: o.courier || '',
      awbNumber: o.awb_number || '',
      estimatedDelivery: o.estimated_delivery || '',
      internalNotes: o.internal_notes || '',
    });
  };

  const updateOrder = async () => {
    try {
      await adminFetch(`/api/admin/orders/${encodeURIComponent(selected.id)}`, {
        method: 'PATCH',
        body: form,
      });
      setToast(`Order ${selected.id} updated to ${form.fulfilmentStatus}.`);
      setSelected(null);
      await load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const NEXT_STAGE_MAP = {
    Pending: 'Order Processing',
    'Order Placed': 'Order Processing',
    'Payment Confirmed': 'Order Processing',
    'Order Processing': 'Packed',
    Packed: 'Shipped',
    Shipped: 'Out for Delivery',
    'Out for Delivery': 'Delivered',
  };

  const quickAdvanceStage = async (o, nextStage) => {
    setBusyId(o.id);
    try {
      await adminFetch(`/api/admin/orders/${encodeURIComponent(o.id)}`, {
        method: 'PATCH',
        body: { fulfilmentStatus: nextStage },
      });
      setToast(`Order ${o.id} moved to ${nextStage}.`);
      await load();
    } catch (err) {
      setToast(err.message);
    } finally {
      setBusyId('');
    }
  };

  const printOrderInvoice = (o) => {
    const itemsHtml = (o.items || [])
      .map(
        (it) =>
          `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${it.name} (${it.unit || '100 g'})</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:center">${it.qty}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">₹${Number(it.unit_price || 0).toFixed(2)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">₹${(Number(it.unit_price || 0) * Number(it.qty || 1)).toFixed(2)}</td></tr>`
      )
      .join('');
    const win = window.open('', '_blank', 'width=760,height=820');
    if (!win) {
      setToast('Please allow popups to print the invoice.');
      return;
    }
    win.document.write(`<!doctype html><html><head><title>Invoice ${o.id}</title></head><body style="font-family:sans-serif;padding:28px;color:#222"><h2>Blendsy Tax Invoice</h2><p><b>Order ID:</b> ${o.id} &nbsp;|&nbsp; <b>Date:</b> ${toLocalYmd(o.created_at)} &nbsp;|&nbsp; <b>Channel:</b> ${o.channel}</p><p><b>Customer:</b> ${o.customer_name || ''} (${o.customer_email || o.customer_phone || ''})</p><p><b>Payment:</b> ${o.payment_method || 'Razorpay'} (${o.payment_status}) &nbsp;|&nbsp; <b>Status:</b> ${o.fulfilment_status}</p><table style="width:100%;border-collapse:collapse;margin-top:16px"><thead><tr style="background:#f6f2eb"><th style="padding:8px;text-align:left">Item</th><th style="padding:8px">Qty</th><th style="padding:8px;text-align:right">Unit Price</th><th style="padding:8px;text-align:right">Line Total</th></tr></thead><tbody>${itemsHtml}</tbody></table><div style="margin-top:16px;text-align:right"><p>GST: ₹${Number(o.gst_tax || 0).toFixed(2)} | Shipping: ₹${Number(o.delivery_fee || 0).toFixed(2)}</p><h3>Grand Total: ₹${Number(o.total || 0).toFixed(2)}</h3></div><script>window.print();</script></body></html>`);
    win.document.close();
  };

  const visible = orders.filter((o) => {
    const chOk = filter === 'ALL' || o.channel === filter || o.fulfilment_status === filter;
    const qOk = `${o.id} ${o.customer_name} ${o.customer_email} ${o.customer_phone || ''} ${o.awb_number || ''}`.toLowerCase().includes(search.toLowerCase());
    const orderYmd = toLocalYmd(o.created_at);
    let dateOk = true;
    if (dateFilter === 'TODAY') dateOk = orderYmd === todayYmd;
    else if (dateFilter === 'YESTERDAY') dateOk = orderYmd === yestYmd;
    else if (dateFilter === '7D') dateOk = orderYmd >= weekAgoYmd && orderYmd <= todayYmd;
    else if (dateFilter === 'MONTH') dateOk = orderYmd >= monthStartYmd && orderYmd <= todayYmd;
    else if (dateFilter === 'CUSTOM') dateOk = orderYmd >= customStart && orderYmd <= customEnd;

    const ps = String(o.payment_status || '');
    let payOk = true;
    if (paymentFilter === 'PAID') payOk = ['Paid', 'Successful'].includes(ps);
    else if (paymentFilter === 'PENDING') payOk = ['Pending', 'pending_razorpay', 'Pending Verification'].includes(ps);
    else if (paymentFilter === 'COD') payOk = ['COD', 'COD_Pending'].includes(ps);
    else if (paymentFilter === 'FAILED') payOk = ['Failed', 'Cancelled', 'Refunded'].includes(ps);

    return chOk && qOk && dateOk && payOk;
  });

  // Group visible orders under Today, Yesterday, Last 7 Days, and Earlier
  const groupedSections = [
    { key: 'TODAY', label: `Today (${todayYmd})`, items: [] },
    { key: 'YESTERDAY', label: `Yesterday (${yestYmd})`, items: [] },
    { key: 'WEEK', label: 'Last 7 Days', items: [] },
    { key: 'EARLIER', label: 'Earlier Orders', items: [] },
  ];
  for (const o of visible) {
    const ymd = toLocalYmd(o.created_at);
    if (ymd === todayYmd) groupedSections[0].items.push(o);
    else if (ymd === yestYmd) groupedSections[1].items.push(o);
    else if (ymd >= weekAgoYmd) groupedSections[2].items.push(o);
    else groupedSections[3].items.push(o);
  }
  const activeGroups = groupedSections.filter((g) => g.items.length > 0);

  const exportOrdersCsv = () => {
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      'Order ID',
      'Date',
      'Customer',
      'Email',
      'Phone',
      'Channel',
      'Payment Method',
      'Payment Status',
      'Fulfilment Status',
      'Courier',
      'AWB',
      'Total (INR)',
    ];
    const lines = [
      header.map(esc).join(','),
      ...visible.map((o) =>
        [
          o.id,
          toLocalYmd(o.created_at),
          o.customer_name || '',
          o.customer_email || '',
          o.customer_phone || '',
          o.channel || 'D2C',
          o.payment_method || '',
          o.payment_status || '',
          o.fulfilment_status || '',
          o.courier || '',
          o.awb_number || '',
          Number(o.total || 0),
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blendsy-orders-${dateFilter.toLowerCase()}-${todayYmd}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setToast(`Exported ${visible.length} order(s) to CSV.`);
  };

  return (
    <>
      <div className="admin-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="admin-search">
            <Search size={15} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Order ID, customer, phone, AWB..." />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {[
              ['ALL', 'All Dates'],
              ['TODAY', 'Today'],
              ['YESTERDAY', 'Yesterday'],
              ['7D', 'Last 7d'],
              ['MONTH', 'This Month'],
              ['CUSTOM', 'Custom'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`admin-btn sm ${dateFilter === id ? 'primary' : ''}`}
                onClick={() => setDateFilter(id)}
              >
                {label}
              </button>
            ))}
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              style={{ height: 32, borderRadius: 8, border: '1px solid #dfd5c8', padding: '0 8px', fontSize: 12, background: '#fff', color: '#2b1d14' }}
              aria-label="Filter by payment status"
            >
              <option value="ALL">All Payments</option>
              <option value="PAID">Paid</option>
              <option value="PENDING">Pending</option>
              <option value="COD">COD</option>
              <option value="FAILED">Failed / Cancelled</option>
            </select>
            <button type="button" className="admin-btn sm" onClick={exportOrdersCsv} title="Export filtered orders to CSV">
              <Download size={13} /> Export CSV
            </button>
            <button type="button" className="admin-btn sm" onClick={load} title="Refresh orders">
              <RefreshCw size={13} />
            </button>
          </div>
        </div>

        {dateFilter === 'CUSTOM' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
            <Calendar size={14} />
            <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #dfd5c8' }} />
            <span>to</span>
            <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #dfd5c8' }} />
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['ALL', 'D2C', 'B2B', 'Order Placed', 'Order Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].map((f) => (
            <button key={f} type="button" className={`admin-btn sm ${filter === f ? 'dark' : ''}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
      </div>

      <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
        {activeGroups.length === 0 ? (
          <div style={{ padding: 24, fontSize: 13, color: '#77685e' }}>
            No matching orders found for the selected filter.
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Type</th>
                  <th>Value</th>
                  <th>Payment</th>
                  <th>{shippingFocus ? 'Courier & AWB' : 'Fulfilment'}</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {activeGroups.map((group) => {
                  const groupTotal = group.items
                    .filter((x) => x.fulfilment_status !== 'Cancelled')
                    .reduce((s, x) => s + Number(x.total || 0), 0);
                  return (
                    <React.Fragment key={group.key}>
                      <tr style={{ background: '#f7f2ea' }}>
                        <td colSpan={7} style={{ padding: '8px 14px', fontSize: 12, fontWeight: 700, color: '#4a3a31' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>{group.label} · {group.items.length} order{group.items.length === 1 ? '' : 's'}</span>
                            <span>Active Value: {inr(groupTotal)}</span>
                          </div>
                        </td>
                      </tr>
                      {group.items.map((o) => {
                        const nextStage = NEXT_STAGE_MAP[o.fulfilment_status];
                        return (
                          <tr key={o.id}>
                            <td>
                              <b>{o.id}</b>
                              <div style={{ fontSize: 11, color: '#8a7b70' }}>{toLocalYmd(o.created_at)}</div>
                            </td>
                            <td>
                              <b>{o.customer_name}</b>
                              <div style={{ fontSize: 11, color: '#8a7b70' }}>{o.customer_email || o.customer_phone}</div>
                            </td>
                            <td><span className="admin-pill">{o.channel}</span></td>
                            <td><b>{inr(o.total)}</b></td>
                            <td>
                              <span className={`admin-pill ${['Successful', 'Paid'].includes(o.payment_status) ? 'green' : ['Failed', 'Cancelled'].includes(o.payment_status) ? 'red' : 'amber'}`}>
                                {o.payment_status}
                              </span>
                            </td>
                            <td>
                              <span className={`admin-pill ${o.fulfilment_status === 'Delivered' ? 'green' : o.fulfilment_status === 'Cancelled' ? 'red' : 'amber'}`}>
                                {o.fulfilment_status}
                              </span>
                              {o.awb_number ? <div style={{ fontSize: 11, color: '#6b5c53' }}>{o.courier} · {o.awb_number}</div> : null}
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {nextStage && o.fulfilment_status !== 'Cancelled' && (
                                  <button
                                    type="button"
                                    className="admin-btn sm"
                                    disabled={busyId === o.id}
                                    onClick={() => quickAdvanceStage(o, nextStage)}
                                    title={`Advance directly to ${nextStage}`}
                                  >
                                    {busyId === o.id ? '...' : <><ArrowRight size={12} /> {nextStage}</>}
                                  </button>
                                )}
                                <button type="button" className="admin-btn sm primary" onClick={() => openOrder(o)}>
                                  {shippingFocus ? <><Truck size={13} /> Ship / Track</> : 'Manage'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <div className="admin-modal-backdrop" onClick={() => setSelected(null)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-panel-head">
              <h3>Order {selected.id} ({selected.channel})</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="admin-btn sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(selected.id);
                    setToast(`Copied ${selected.id}`);
                  }}
                >
                  <Copy size={13} /> Copy ID
                </button>
                {['Paid', 'Successful'].includes(selected.payment_status) && (
                  <button type="button" className="admin-btn sm" onClick={() => printOrderInvoice(selected)}>
                    <Printer size={13} /> Invoice
                  </button>
                )}
                <button type="button" className="admin-btn sm" onClick={() => setSelected(null)}><X size={15} /></button>
              </div>
            </div>
            <p style={{ fontSize: 13, margin: '0 0 12px', color: '#5a4a41' }}>
              <b>{selected.customer_name}</b> · {selected.customer_phone} ·{' '}
              {selected.delivery?.formatted_address ||
                [
                  selected.delivery?.address || selected.delivery?.line1,
                  selected.delivery?.city,
                  selected.delivery?.state,
                  selected.delivery?.pin || selected.delivery?.pincode,
                ]
                  .filter(Boolean)
                  .join(', ')}
            </p>
            <div style={{ background: '#f6f2eb', borderRadius: 8, padding: 10, marginBottom: 14, fontSize: 12.5 }}>
              {(selected.items || []).map((it) => (
                <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                  <span>{it.name} ({it.unit}) × {it.qty}</span>
                  <b>{inr(it.unit_price * it.qty)}</b>
                </div>
              ))}
              <div style={{ borderTop: '1px solid #dcd1c2', marginTop: 6, paddingTop: 6, display: 'flex', justifyContent: 'space-between' }}>
                <span>Total (incl. GST {inr(selected.gst_tax)} &amp; Ship {inr(selected.delivery_fee)})</span>
                <b>{inr(selected.total)}</b>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#6b5c53', marginBottom: 6 }}>Quick Stage Switch</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {STAGES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`admin-btn sm ${form.fulfilmentStatus === st ? 'dark' : ''}`}
                    onClick={() => setForm({ ...form, fulfilmentStatus: st })}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="admin-form-grid">
              <div className="admin-field">
                <label>Fulfilment / 7-Stage Status</label>
                <select value={form.fulfilmentStatus} onChange={(e) => setForm({ ...form, fulfilmentStatus: e.target.value })}>
                  {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Payment Status</label>
                <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })}>
                  {['Pending', 'pending_razorpay', 'Pending Verification', 'Successful', 'Paid', 'Failed', 'COD', 'COD_Pending', 'Refunded', 'Cancelled'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="admin-field"><label>Courier Partner</label><input value={form.courier} onChange={(e) => setForm({ ...form, courier: e.target.value })} placeholder="e.g. Delhivery / Shiprocket" /></div>
              <div className="admin-field"><label>Tracking / AWB Number</label><input value={form.awbNumber} onChange={(e) => setForm({ ...form, awbNumber: e.target.value })} placeholder="AWB123456789" /></div>
              <div className="admin-field"><label>Estimated Delivery Date</label><input type="date" value={form.estimatedDelivery || ''} onChange={(e) => setForm({ ...form, estimatedDelivery: e.target.value })} /></div>
              <div className="admin-field wide"><label>Internal Notes</label><textarea rows="2" value={form.internalNotes} onChange={(e) => setForm({ ...form, internalNotes: e.target.value })} /></div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                {!['Paid', 'Successful'].includes(form.paymentStatus) && (
                  <button
                    type="button"
                    className="admin-btn sm"
                    onClick={() => setForm({ ...form, paymentStatus: 'Paid' })}
                  >
                    Mark as Paid
                  </button>
                )}
                {form.fulfilmentStatus !== 'Cancelled' && (
                  <button
                    type="button"
                    className="admin-btn sm"
                    style={{ color: '#a62b1c' }}
                    onClick={() => setForm({ ...form, fulfilmentStatus: 'Cancelled', paymentStatus: 'Cancelled' })}
                  >
                    Cancel Order
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="admin-btn" onClick={() => setSelected(null)}>Close</button>
                <button type="button" className="admin-btn primary" onClick={updateOrder}><Check size={14} /> Save Order Update</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ==========================================================================
   4. INVENTORY (4-TAB + MODALS) & INGREDIENTS (MASTER DATA)
   ========================================================================== */
export function AdminInventory({ setToast, mode = 'inventory' }) {
  const [tab, setTab] = useState(mode === 'ingredients' ? 'ingredients' : 'overview');
  const [ingredients, setIngredients] = useState([]);
  const [movements, setMovements] = useState([]);
  const [batches, setBatches] = useState([]);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [detailIng, setDetailIng] = useState(null);
  const [moveForm, setMoveForm] = useState({ ingredientId: '', movementType: 'receive', qty: '10', note: '' });
  const [newIng, setNewIng] = useState({ name: '', category: 'Whole Spices', supplier: '', purchaseCost: '350', availableQty: '25', minStockLevel: '10' });

  useEffect(() => {
    setTab(mode === 'ingredients' ? 'ingredients' : 'overview');
  }, [mode]);

  const load = async () => {
    const [res, qRes] = await Promise.all([
      adminFetch('/api/admin/ingredients'),
      adminFetch('/api/admin/batches').catch(() => ({ batches: [] })),
    ]);
    setIngredients(res.ingredients || []);
    setMovements(res.movements || []);
    setBatches(qRes.batches || []);
    if (!moveForm.ingredientId && res.ingredients?.[0]) {
      setMoveForm((m) => ({ ...m, ingredientId: String(res.ingredients[0].id) }));
    }
  };
  useEffect(() => { load(); }, []);

  const recordMovement = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/api/admin/inventory/movements', { method: 'POST', body: moveForm });
      setToast('Stock movement recorded & available stock updated.');
      setMoveForm((m) => ({ ...m, note: '' }));
      setShowMoveModal(false);
      await load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const addIngredient = async (e) => {
    e.preventDefault();
    if (!newIng.name.trim()) return;
    try {
      await adminFetch('/api/admin/ingredients', { method: 'POST', body: newIng });
      setNewIng({ name: '', category: 'Whole Spices', supplier: '', purchaseCost: '350', availableQty: '25', minStockLevel: '10' });
      setToast('Ingredient added to master catalogue.');
      setShowAddModal(false);
      await load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const totalValuation = Math.round(ingredients.reduce((s, i) => s + Number(i.available_qty || 0) * Number(i.purchase_cost || 0), 0));
  const lowCount = ingredients.filter((i) => Number(i.available_qty) <= Number(i.min_stock_level)).length;

  return (
    <div className="adm-dashboard">
      <div className="adm-intro-bar">
        <div>
          <span className="adm-eyebrow">{mode === 'ingredients' ? 'MASTER SPECIFICATIONS' : 'WAREHOUSE & STOCK CONTROL'}</span>
          <h1>{mode === 'ingredients' ? 'Ingredients Master Data' : 'Inventory Management'}</h1>
          <p>
            {mode === 'ingredients'
              ? 'Ingredient origins, suppliers, grades, moisture specifications, and unit purchase costs.'
              : 'Live stock valuation, reorder alerts, batch expiry tracking, and stock-in/out movements.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="admin-btn primary" onClick={() => setShowMoveModal(true)}>
            <Package size={14} /> Receive / Adjust Stock
          </button>
          <button type="button" className="admin-btn" onClick={() => setShowAddModal(true)}>
            <Plus size={14} /> Add Ingredient
          </button>
        </div>
      </div>

      {mode === 'inventory' && (
        <div className="cs-tabs">
          {[
            ['overview', 'Stock Overview', ingredients.length],
            ['ingredients', 'Ingredients', ingredients.length],
            ['batches', 'Batches & Expiry', batches.length],
            ['movements', 'Stock Movements', movements.length],
          ].map(([id, lbl, cnt]) => (
            <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {lbl} <span>{cnt}</span>
            </button>
          ))}
        </div>
      )}

      {(tab === 'overview' || tab === 'ingredients') && (
        <>
          <div className="adm-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <div className="adm-kpi-card"><div className="adm-kpi-top"><span className="adm-kpi-label">STOCK VALUATION</span></div><div className="adm-kpi-mid"><strong>{inr(totalValuation)}</strong></div></div>
            <div className="adm-kpi-card"><div className="adm-kpi-top"><span className="adm-kpi-label">ACTIVE INGREDIENTS</span></div><div className="adm-kpi-mid"><strong>{ingredients.length}</strong></div></div>
            <div className="adm-kpi-card"><div className="adm-kpi-top"><span className="adm-kpi-label">REORDER ALERTS</span></div><div className="adm-kpi-mid"><strong style={{ color: lowCount > 0 ? '#B64B35' : '#416B60' }}>{lowCount}</strong></div></div>
            <div className="adm-kpi-card"><div className="adm-kpi-top"><span className="adm-kpi-label">TRACKED BATCHES</span></div><div className="adm-kpi-mid"><strong>{batches.length}</strong></div></div>
          </div>

          <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Ingredient</th>
                    <th>{mode === 'ingredients' ? 'Origin & Grade' : 'Supplier'}</th>
                    <th>{mode === 'ingredients' ? 'Moisture Spec' : 'Cost/kg'}</th>
                    <th>Available</th>
                    <th>Min Level</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {ingredients.map((i) => {
                    const low = Number(i.available_qty) <= Number(i.min_stock_level);
                    return (
                      <tr key={i.id}>
                        <td><b>{i.name}</b><div style={{ fontSize: 11, color: '#77685e' }}>{i.category}</div></td>
                        <td>{mode === 'ingredients' ? `${i.origin || 'Kerala, India'} · ${i.grade || 'Grade-A'}` : i.supplier}</td>
                        <td>{mode === 'ingredients' ? (i.moisture_spec || '<= 9.0%') : inr(i.purchase_cost)}</td>
                        <td><b>{i.available_qty} {i.unit}</b></td>
                        <td>{i.min_stock_level} {i.unit}</td>
                        <td><span className={`admin-pill ${low ? 'red' : 'green'}`}>{low ? 'Reorder Needed' : 'Healthy'}</span></td>
                        <td>
                          <button type="button" className="adm-link-btn" onClick={() => setDetailIng(i)}>Details</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'batches' && (
        <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Batch Code</th><th>Product</th><th>Supplier</th><th>Received</th><th>Expiry</th><th>Remaining</th><th>Quality</th></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td><b>{b.batch_code}</b></td>
                    <td>{b.product_name}</td>
                    <td>{b.supplier}</td>
                    <td>{b.received_date}</td>
                    <td>{b.expiry_date}</td>
                    <td>{b.qty_remaining} / {b.qty_received} kg</td>
                    <td><span className={`admin-pill ${b.quality_status === 'Approved' ? 'green' : 'amber'}`}>{b.quality_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="admin-panel">
          <div className="admin-panel-head"><h3>Stock Movement Ledger</h3></div>
          {movements.length === 0 ? (
            <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No stock movements recorded yet.</p>
          ) : (
            movements.slice(0, 20).map((m) => (
              <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0e8dc', fontSize: 12.5 }}>
                <span><b>{m.item_name}</b> · {m.movement_type} ({m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta} {m.unit}) {m.note ? `— ${m.note}` : ''}</span>
                <span style={{ color: '#8a7b70' }}>{m.actor} · {m.created_at.slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))
          )}
        </div>
      )}

      {showMoveModal && (
        <div className="admin-modal-bg" onClick={() => setShowMoveModal(false)}>
          <form className="admin-modal" onClick={(e) => e.stopPropagation()} onSubmit={recordMovement}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>Receive / Adjust Stock</h2>
              <button type="button" className="admin-btn sm" onClick={() => setShowMoveModal(false)}><X size={14} /></button>
            </div>
            <div className="admin-form-grid">
              <div className="admin-field wide">
                <label>Ingredient</label>
                <select value={moveForm.ingredientId} onChange={(e) => setMoveForm({ ...moveForm, ingredientId: e.target.value })}>
                  {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.available_qty} {i.unit})</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Movement Type</label>
                <select value={moveForm.movementType} onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value })}>
                  <option value="receive">Receive New Stock (+)</option>
                  <option value="adjust">Manual Adjustment (+/-)</option>
                  <option value="damage">Damaged Stock (-)</option>
                  <option value="wastage">Wastage Record (-)</option>
                </select>
              </div>
              <div className="admin-field"><label>Quantity (kg)</label><input type="number" step="0.5" value={moveForm.qty} onChange={(e) => setMoveForm({ ...moveForm, qty: e.target.value })} required /></div>
              <div className="admin-field wide"><label>Supplier Invoice / Note</label><input value={moveForm.note} onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })} placeholder="Invoice or batch reference" /></div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="admin-btn" onClick={() => setShowMoveModal(false)}>Cancel</button>
              <button type="submit" className="admin-btn primary">Record Movement</button>
            </div>
          </form>
        </div>
      )}

      {showAddModal && (
        <div className="admin-modal-bg" onClick={() => setShowAddModal(false)}>
          <form className="admin-modal" onClick={(e) => e.stopPropagation()} onSubmit={addIngredient}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>Add Raw Ingredient</h2>
              <button type="button" className="admin-btn sm" onClick={() => setShowAddModal(false)}><X size={14} /></button>
            </div>
            <div className="admin-form-grid">
              <div className="admin-field"><label>Ingredient Name *</label><input value={newIng.name} onChange={(e) => setNewIng({ ...newIng, name: e.target.value })} required /></div>
              <div className="admin-field"><label>Category</label><input value={newIng.category} onChange={(e) => setNewIng({ ...newIng, category: e.target.value })} /></div>
              <div className="admin-field"><label>Supplier</label><input value={newIng.supplier} onChange={(e) => setNewIng({ ...newIng, supplier: e.target.value })} /></div>
              <div className="admin-field"><label>Cost / kg (₹)</label><input type="number" value={newIng.purchaseCost} onChange={(e) => setNewIng({ ...newIng, purchaseCost: e.target.value })} /></div>
              <div className="admin-field"><label>Initial Qty (kg)</label><input type="number" value={newIng.availableQty} onChange={(e) => setNewIng({ ...newIng, availableQty: e.target.value })} /></div>
              <div className="admin-field"><label>Reorder Threshold (kg)</label><input type="number" value={newIng.minStockLevel} onChange={(e) => setNewIng({ ...newIng, minStockLevel: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="admin-btn" onClick={() => setShowAddModal(false)}>Cancel</button>
              <button type="submit" className="admin-btn primary">Add Ingredient</button>
            </div>
          </form>
        </div>
      )}

      {detailIng && (
        <div className="admin-modal-bg" onClick={() => setDetailIng(null)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>{detailIng.name}</h2>
              <button type="button" className="admin-btn sm" onClick={() => setDetailIng(null)}><X size={14} /></button>
            </div>
            <div className="adm-inv-metrics">
              <div><span>Category</span><b>{detailIng.category}</b></div>
              <div><span>Origin</span><b>{detailIng.origin || 'Kerala, India'}</b></div>
              <div><span>Grade</span><b>{detailIng.grade || 'Grade-A Export'}</b></div>
              <div><span>Moisture Spec</span><b>{detailIng.moisture_spec || '<= 9.0%'}</b></div>
              <div><span>Purchase Cost</span><b>{inr(detailIng.purchase_cost)}/{detailIng.unit}</b></div>
              <div><span>Available Stock</span><b>{detailIng.available_qty} {detailIng.unit}</b></div>
            </div>
            <p style={{ fontSize: 12.5, color: '#6b5c53', marginTop: 12 }}>Supplier: <b>{detailIng.supplier}</b></p>
            <h4 style={{ margin: '14px 0 8px' }}>Recent Movements for {detailIng.name}</h4>
            {movements.filter((m) => m.item_name === detailIng.name).length === 0 ? (
              <p style={{ fontSize: 12.5, color: '#8a7b70' }}>No stock movements logged for this ingredient yet.</p>
            ) : (
              movements.filter((m) => m.item_name === detailIng.name).slice(0, 6).map((m) => (
                <div key={m.id} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid #EFE7DC', display: 'flex', justifyContent: 'space-between' }}>
                  <span>{m.movement_type} ({m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta} {m.unit})</span>
                  <span>{m.created_at.slice(0, 10)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
