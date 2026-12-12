import React, { useEffect, useState } from 'react';
import { BookOpen, Calendar, Edit3, Eye, Globe, Plus, Trash2, Upload, X } from 'lucide-react';
import { adminFetch, fmtDate, uploadAdminFile } from './adminApi';

const EDITORIAL_CATEGORIES = [
  'Spice Stories',
  'Flavour of the Month',
  'The Art of Blending',
  'Regional Flavours',
  'Recipe Editorials',
  'Behind the Blend',
  'Seasonal Collections',
];

const EMPTY_STORY = {
  title: '',
  category: 'Spice Stories',
  intro: '',
  content: '',
  coverImage: '/products/garam masala.png',
  videoUrl: '',
  featuredIngredients: '',
  relatedRecipes: '',
  relatedProductIds: [],
  collectionCta: 'Shop This Collection',
  status: 'draft',
  scheduledAt: '',
};

export function AdminEditorialCms({ setToast }) {
  const [stories, setStories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // { mode: 'create'|'edit', id?, form }
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [ed, pr] = await Promise.all([
        adminFetch('/api/admin/editorial'),
        adminFetch('/api/admin/products'),
      ]);
      setStories(ed.stories || []);
      setProducts(pr.products || []);
    } catch (e) {
      setToast?.(e.message || 'Failed to load editorial lookbook.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => setModal({ mode: 'create', form: { ...EMPTY_STORY } });

  const openEdit = (s) =>
    setModal({
      mode: 'edit',
      id: s.id,
      form: {
        title: s.title,
        category: s.category,
        intro: s.intro || '',
        content: s.content || '',
        coverImage: s.coverImage || '/products/garam masala.png',
        videoUrl: s.videoUrl || '',
        featuredIngredients: (s.featuredIngredients || []).join(', '),
        relatedRecipes: (s.relatedRecipes || []).join(', '),
        relatedProductIds: s.relatedProductIds || [],
        collectionCta: s.collectionCta || 'Shop This Collection',
        status: s.status || 'draft',
        scheduledAt: s.scheduledAt || '',
      },
    });

  const handleCoverUpload = async (file) => {
    if (!file) return;
    try {
      const res = await uploadAdminFile(file, { bucket: 'product-images', folder: 'editorial' });
      setModal((m) => ({ ...m, form: { ...m.form, coverImage: res.url } }));
      setToast?.('Cover image uploaded.');
    } catch (e) {
      setToast?.(e.message);
    }
  };

  const toggleProductLink = (pid) => {
    setModal((m) => {
      const cur = m.form.relatedProductIds || [];
      const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid];
      return { ...m, form: { ...m.form, relatedProductIds: next } };
    });
  };

  const saveStory = async (e) => {
    e.preventDefault();
    if (!modal) return;
    setSaving(true);
    try {
      const payload = {
        ...modal.form,
        featuredIngredients: modal.form.featuredIngredients.split(',').map((s) => s.trim()).filter(Boolean),
        relatedRecipes: modal.form.relatedRecipes.split(',').map((s) => s.trim()).filter(Boolean),
      };
      if (modal.mode === 'create') {
        await adminFetch('/api/admin/editorial', { method: 'POST', body: payload });
        setToast?.('Editorial story created.');
      } else {
        await adminFetch(`/api/admin/editorial/${modal.id}`, { method: 'PATCH', body: payload });
        setToast?.('Editorial story updated.');
      }
      setModal(null);
      await load();
    } catch (err) {
      setToast?.(err.message);
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (s, status) => {
    try {
      await adminFetch(`/api/admin/editorial/${s.id}`, { method: 'PATCH', body: { status } });
      setToast?.(`Story "${s.title}" marked ${status}.`);
      await load();
    } catch (err) {
      setToast?.(err.message);
    }
  };

  const deleteStory = async (s) => {
    if (!window.confirm(`Delete editorial story "${s.title}"?`)) return;
    try {
      await adminFetch(`/api/admin/editorial/${s.id}`, { method: 'DELETE' });
      setToast?.('Editorial story deleted.');
      await load();
    } catch (err) {
      setToast?.(err.message);
    }
  };

  if (loading && stories.length === 0) {
    return <div className="admin-card" style={{ padding: 28 }}>Loading Editorial Lookbook CMS...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="admin-page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="admin-eyebrow">EXPLORE · EDITORIAL DISCOVERY</span>
          <h1 className="admin-page-title">Editorial Lookbook CMS</h1>
          <p className="admin-page-sub">
            Create, edit, schedule, publish, and link live catalogue products to interactive Editorial Lookbook stories.
          </p>
        </div>
        <button type="button" className="admin-btn primary" onClick={openCreate}>
          <Plus size={15} /> Create Editorial Story
        </button>
      </div>

      <div className="admin-card" style={{ padding: 20 }}>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Story</th>
                <th>Category</th>
                <th>Linked Products</th>
                <th>Status</th>
                <th>Updated</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {stories.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <img src={s.coverImage || '/products/garam masala.png'} alt={s.title} style={{ width: 48, height: 36, borderRadius: 6, objectFit: 'cover' }} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{s.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--admin-muted)' }}>{s.intro?.slice(0, 70)}</div>
                      </div>
                    </div>
                  </td>
                  <td><span className="admin-badge">{s.category}</span></td>
                  <td>{s.relatedProductIds?.length || 0} products</td>
                  <td>
                    <span className={`admin-badge ${s.status === 'published' ? 'success' : s.status === 'scheduled' ? 'warning' : ''}`}>
                      {s.status}
                    </span>
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--admin-muted)' }}>{fmtDate(s.updatedAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button type="button" className="admin-btn sm" onClick={() => openEdit(s)}><Edit3 size={13} /> Edit</button>
                      {s.status !== 'published' ? (
                        <button type="button" className="admin-btn sm primary" onClick={() => quickStatus(s, 'published')}>
                          <Globe size={13} /> Publish
                        </button>
                      ) : (
                        <button type="button" className="admin-btn sm" onClick={() => quickStatus(s, 'draft')}>
                          Unpublish
                        </button>
                      )}
                      <button type="button" className="admin-btn sm" style={{ color: '#a62b1c' }} onClick={() => deleteStory(s)}>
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

      {modal && (
        <div className="admin-modal-backdrop" onClick={() => setModal(null)}>
          <div className="admin-modal" style={{ maxWidth: 780, maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>
                <BookOpen size={17} style={{ verticalAlign: -2, marginRight: 6 }} />
                {modal.mode === 'create' ? 'Create Editorial Story' : 'Edit Editorial Story'}
              </h2>
              <button type="button" className="admin-icon-btn" onClick={() => setModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={saveStory} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
                <div className="admin-field">
                  <label>Story Title *</label>
                  <input required value={modal.form.title} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, title: e.target.value } }))} placeholder="e.g. Monsoon Harvest: Wayanad Pepper" />
                </div>
                <div className="admin-field">
                  <label>Category *</label>
                  <select value={modal.form.category} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, category: e.target.value } }))}>
                    {EDITORIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="admin-field">
                <label>Introduction / Subtitle</label>
                <input value={modal.form.intro} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, intro: e.target.value } }))} placeholder="Short editorial lead..." />
              </div>

              <div className="admin-field">
                <label>Editorial Story Content</label>
                <textarea rows="4" value={modal.form.content} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, content: e.target.value } }))} placeholder="Full story copy..." />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="admin-field">
                  <label>Cover Image</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input value={modal.form.coverImage} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, coverImage: e.target.value } }))} style={{ flex: 1 }} />
                    <label className="admin-btn sm" style={{ cursor: 'pointer', margin: 0 }}>
                      <Upload size={13} />
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleCoverUpload(e.target.files?.[0])} />
                    </label>
                  </div>
                </div>
                <div className="admin-field">
                  <label>Video URL (optional)</label>
                  <input value={modal.form.videoUrl} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, videoUrl: e.target.value } }))} placeholder="/uploads/... or https://..." />
                </div>
                <div className="admin-field">
                  <label>Featured Ingredients (comma separated)</label>
                  <input value={modal.form.featuredIngredients} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, featuredIngredients: e.target.value } }))} placeholder="Tellicherry Pepper, Cardamom" />
                </div>
                <div className="admin-field">
                  <label>Related Recipes (comma separated)</label>
                  <input value={modal.form.relatedRecipes} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, relatedRecipes: e.target.value } }))} placeholder="Pepper Roast, Cracked Pepper Rasam" />
                </div>
                <div className="admin-field">
                  <label>Publish Status</label>
                  <select value={modal.form.status} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, status: e.target.value } }))}>
                    <option value="draft">Draft</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="published">Published</option>
                  </select>
                </div>
                <div className="admin-field">
                  <label><Calendar size={12} /> Schedule Date (if Scheduled)</label>
                  <input type="datetime-local" value={modal.form.scheduledAt} onChange={(e) => setModal((m) => ({ ...m, form: { ...m.form, scheduledAt: e.target.value } }))} />
                </div>
              </div>

              <div className="admin-field">
                <label>Link Live Catalogue Products ({modal.form.relatedProductIds.length} selected)</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 130, overflowY: 'auto', padding: 8, border: '1px solid var(--admin-border)', borderRadius: 8, background: '#fcfaf7' }}>
                  {products.map((p) => {
                    const selected = modal.form.relatedProductIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleProductLink(p.id)}
                        className={`admin-btn sm ${selected ? 'primary' : ''}`}
                        style={{ fontSize: 11.5 }}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 8 }}>
                <button type="button" className="admin-btn" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="admin-btn primary" disabled={saving}>
                  <Eye size={14} /> {saving ? 'Saving...' : 'Save Editorial Story'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
