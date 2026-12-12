import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle2, PackagePlus, Upload } from 'lucide-react';
import { adminFetch, buildProductPrimaryPath, extractFileExtension, inr, uploadAdminFile } from './adminApi';

const CATEGORIES = [
  'Signature Masalas',
  'Whole Spices',
  'Ground Spices',
  'Regional & Traditional',
  'Seasonings',
  'Everyday Cooking',
  'Experimental & Fusion',
];

const INITIAL_FORM = {
  name: '',
  sku: '',
  kind: 'Signature Masalas',
  sourceType: 'admin',
  creatorName: '',
  unit: '100 g',
  packSizesText: '100 g, 250 g, 500 g',
  heat: 'Medium',
  price: '249',
  mrp: '299',
  wholesalePrice: '520',
  moqKg: '5',
  stockQty: '50',
  minStockLevel: '10',
  origin: 'Malabar, Kerala',
  note: '',
  description: '',
  usp: '',
  image: '/products/garam masala.png',
  videoUrl: '',
  published: true,
  archived: false,
};

export function AdminAddProduct({ setToast, navigate }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [recentProducts, setRecentProducts] = useState([]);
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [saving, setSaving] = useState(false);

  const loadRecent = async () => {
    try {
      const res = await adminFetch('/api/admin/products');
      setRecentProducts(res.products || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadRecent();
  }, []);

  const handleImageUpload = async (file) => {
    if (!file) return;
    try {
      const skuKey = form.sku || form.name || 'new-product';
      const res = await uploadAdminFile(file, {
        bucket: 'product-images',
        folder: 'products',
        path: buildProductPrimaryPath(skuKey, extractFileExtension(file, 'png')),
      });
      setForm((f) => ({ ...f, image: res.url }));
      setToast?.('Product image uploaded.');
    } catch (e) {
      setToast?.(e.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !Number(form.price)) {
      setToast?.('Product name and selling price (> 0) are required.');
      return;
    }
    setSaving(true);
    try {
      await adminFetch('/api/admin/products', {
        method: 'POST',
        body: {
          ...form,
          packSizes: form.packSizesText.split(',').map((s) => s.trim()).filter(Boolean),
          price: Number(form.price),
          mrp: form.mrp ? Number(form.mrp) : null,
          wholesalePrice: Number(form.wholesalePrice || 480),
          moqKg: Number(form.moqKg || 5),
          stockQty: Number(form.stockQty || 0),
          minStockLevel: Number(form.minStockLevel || 10),
        },
      });
      setToast?.(`Product "${form.name}" created (${form.sourceType === 'creator' ? 'Creator-Submitted' : 'Admin-Created'}).`);
      setForm(INITIAL_FORM);
      await loadRecent();
    } catch (err) {
      setToast?.(err.message || 'Could not create product.');
    } finally {
      setSaving(false);
    }
  };

  const togglePublishArchive = async (p, patch) => {
    try {
      await adminFetch(`/api/admin/products/${p.id}`, { method: 'PATCH', body: patch });
      setToast?.(`Updated "${p.name}".`);
      await loadRecent();
    } catch (err) {
      setToast?.(err.message);
    }
  };

  const visibleProducts = recentProducts.filter((p) => {
    if (sourceFilter === 'admin') return (p.sourceType || 'admin') === 'admin';
    if (sourceFilter === 'creator') return p.sourceType === 'creator';
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="admin-page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <span className="admin-eyebrow">CATALOGUE MANAGEMENT</span>
          <h1 className="admin-page-title">Admin Add Product</h1>
          <p className="admin-page-sub">
            Create official Blendsy products or add curated creator products directly into the catalogue with full variant, media, inventory, and publish controls.
          </p>
        </div>
        <button type="button" className="admin-btn" onClick={() => navigate?.('/admin/products')}>
          View Full Product Catalogue
        </button>
      </div>

      <form className="admin-card" style={{ padding: 22 }} onSubmit={handleCreate}>
        <h3 style={{ margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 7 }}>
          <PackagePlus size={17} /> New Product Specification
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div className="admin-field">
            <label>Product Source *</label>
            <select value={form.sourceType} onChange={(e) => setForm({ ...form, sourceType: e.target.value })}>
              <option value="admin">Admin-Created (Blendsy Official)</option>
              <option value="creator">Creator-Submitted (Curated Partner)</option>
            </select>
          </div>
          {form.sourceType === 'creator' && (
            <div className="admin-field">
              <label>Creator Name</label>
              <input value={form.creatorName} onChange={(e) => setForm({ ...form, creatorName: e.target.value })} placeholder="e.g. Chef Meera Nair" />
            </div>
          )}
          <div className="admin-field">
            <label>Product Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Smoked Kashmiri Rogan Masala" />
          </div>
          <div className="admin-field">
            <label>SKU (auto if blank)</label>
            <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="BL-SKU-..." />
          </div>
          <div className="admin-field">
            <label>Category *</label>
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="admin-field">
            <label>Selling Price (₹) *</label>
            <input type="number" required min={1} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>MRP (₹)</label>
            <input type="number" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>Pack / Weight Variants</label>
            <input value={form.packSizesText} onChange={(e) => setForm({ ...form, packSizesText: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>Initial Stock Qty</label>
            <input type="number" min={0} value={form.stockQty} onChange={(e) => setForm({ ...form, stockQty: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>Wholesale Rate (₹/kg)</label>
            <input type="number" value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>Origin</label>
            <input value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>Product Image</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} style={{ flex: 1 }} />
              <label className="admin-btn sm" style={{ cursor: 'pointer', margin: 0 }}>
                <Upload size={13} />
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleImageUpload(e.target.files?.[0])} />
              </label>
            </div>
          </div>
          <div className="admin-field">
            <label>Product Video URL (optional)</label>
            <input value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })} placeholder="/uploads/..." />
          </div>
        </div>

        <div className="admin-field" style={{ marginTop: 12 }}>
          <label>Short Tasting Note / USP</label>
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value, usp: e.target.value })} placeholder="Bold, stone-milled coastal aroma..." />
        </div>
        <div className="admin-field" style={{ marginTop: 12 }}>
          <label>Full Description</label>
          <textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>

        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 14, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
            Publish immediately to live storefront
          </label>
          <button type="submit" className="admin-btn primary" disabled={saving}>
            <CheckCircle2 size={15} /> {saving ? 'Creating...' : 'Create Product'}
          </button>
        </div>
      </form>

      {/* Source-distinguished Catalogue Quick List */}
      <div className="admin-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Catalogue by Source ({visibleProducts.length})</h3>
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              { id: 'ALL', label: 'All Products' },
              { id: 'admin', label: 'Admin-Created' },
              { id: 'creator', label: 'Creator-Submitted' },
            ].map((f) => (
              <button key={f.id} type="button" className={`admin-btn sm ${sourceFilter === f.id ? 'primary' : ''}`} onClick={() => setSourceFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Source</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.slice(0, 15).map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong><div style={{ fontSize: 11.5, color: 'var(--admin-muted)' }}>{p.sku}</div></td>
                  <td>
                    <span className={`admin-badge ${p.sourceType === 'creator' ? 'warning' : ''}`}>
                      {p.sourceType === 'creator' ? `Creator · ${p.creatorName || 'Partner'}` : 'Admin-Created'}
                    </span>
                  </td>
                  <td>{p.kind}</td>
                  <td><strong>{inr(p.price)}</strong></td>
                  <td>{p.stockQty}</td>
                  <td>
                    <span className={`admin-badge ${p.archived ? 'danger' : p.published ? 'success' : ''}`}>
                      {p.archived ? 'Archived' : p.published ? 'Published' : 'Unpublished'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button type="button" className="admin-btn sm" onClick={() => togglePublishArchive(p, { published: !p.published, archived: false })}>
                        {p.published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button type="button" className="admin-btn sm" onClick={() => togglePublishArchive(p, { archived: !p.archived, published: p.archived ? true : false })}>
                        <Archive size={12} /> {p.archived ? 'Restore' : 'Archive'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
