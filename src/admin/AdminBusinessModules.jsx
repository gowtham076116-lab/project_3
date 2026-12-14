import React, { useEffect, useState } from 'react';
import { Check, Download, Plus, Search, ShieldCheck, Upload, X } from 'lucide-react';
import {
  adminFetch,
  buildBatchCoaPath,
  extractFileExtension,
  fetchSupabaseCustomers,
  inr,
  resolveMediaUrl,
  updateSupabaseCustomerStatus,
  uploadAdminFile,
} from './adminApi';

/* ==========================================================================
   5. CUSTOMERS
   ========================================================================== */
export function AdminCustomers({ setToast }) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');

  const load = async () => {
    try {
      const res = await fetchSupabaseCustomers();
      setCustomers(res.customers || []);
    } catch (err) {
      setToast?.(err.message || 'Could not load customers from Supabase.');
    }
  };
  useEffect(() => { load(); }, []);

  const toggleStatus = async (c) => {
    try {
      const next = c.status === 'active' ? 'suspended' : 'active';
      await updateSupabaseCustomerStatus(c.id, next);
      setToast(`Customer ${c.name} marked ${next}.`);
      load();
    } catch (err) {
      setToast?.(err.message || 'Could not update customer status.');
    }
  };

  const visible = customers.filter((c) => `${c.name} ${c.email} ${c.phone} ${c.city}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-search"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer name, email, city..." /></div>
      </div>
      <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
        {visible.length === 0 ? (
          <div style={{ padding: 24, fontSize: 13, color: '#77685e' }}>No registered customers in database yet. Customers are recorded automatically when orders are placed.</div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Customer</th><th>Contact</th><th>Location</th><th>Orders</th><th>Spend</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {visible.map((c) => (
                  <tr key={c.id}>
                    <td><b>{c.name}</b><div style={{ fontSize: 11, color: '#8a7b70' }}>{c.id}</div></td>
                    <td>{c.email}<div style={{ fontSize: 11, color: '#8a7b70' }}>{c.phone}</div></td>
                    <td>{c.city} {c.pin}</td>
                    <td><b>{c.total_orders}</b></td>
                    <td><b>{inr(c.total_spending)}</b></td>
                    <td><span className={`admin-pill ${c.status === 'active' ? 'green' : 'red'}`}>{c.status}</span></td>
                    <td>
                      <button type="button" className="admin-btn sm" onClick={() => toggleStatus(c)}>
                        {c.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/* ==========================================================================
   6. B2B BUSINESSES (KYC & REQUESTS / RFQs)
   ========================================================================== */
export function AdminB2B({ setToast }) {
  const [businesses, setBusinesses] = useState([]);
  const [requests, setRequests] = useState([]);
  const [quoteRates, setQuoteRates] = useState({});

  const load = async () => {
    const res = await adminFetch('/api/admin/b2b');
    setBusinesses(res.businesses || []);
    setRequests(res.requests || []);
  };
  useEffect(() => { load(); }, []);

  const updateKyc = async (biz, kycStatus) => {
    await adminFetch(`/api/admin/b2b/businesses/${encodeURIComponent(biz.id)}`, {
      method: 'PATCH',
      body: { kycStatus, accountStatus: kycStatus === 'rejected' ? 'suspended' : 'active' },
    });
    setToast(`${biz.company_name} KYC marked ${kycStatus}.`);
    load();
  };

  const updateRequest = async (reqItem, status) => {
    await adminFetch(`/api/admin/b2b/requests/${encodeURIComponent(reqItem.id)}`, {
      method: 'PATCH',
      body: { status, quotedRate: quoteRates[reqItem.id] || reqItem.quoted_rate || 520 },
    });
    setToast(`Request ${reqItem.id} updated to ${status}.`);
    load();
  };

  return (
    <>
      <div className="admin-panel">
        <div className="admin-panel-head"><h3>B2B Business Registrations &amp; KYC</h3></div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Business</th><th>Contact</th><th>GSTIN / FSSAI</th><th>Documents</th><th>KYC Status</th><th>Actions</th></tr></thead>
            <tbody>
              {businesses.map((b) => (
                <tr key={b.id}>
                  <td><b>{b.company_name}</b><div style={{ fontSize: 11, color: '#8a7b70' }}>{b.business_type}</div></td>
                  <td>{b.contact_name}<div style={{ fontSize: 11, color: '#8a7b70' }}>{b.email} · {b.phone}</div></td>
                  <td style={{ fontSize: 12 }}>{b.gstin || '—'}<div style={{ color: '#8a7b70' }}>{b.fssai || '—'}</div></td>
                  <td style={{ fontSize: 11.5 }}>{(b.docs || []).map((d) => d.type).join(', ') || 'None'}</td>
                  <td><span className={`admin-pill ${b.kyc_status === 'approved' ? 'green' : b.kyc_status === 'rejected' ? 'red' : 'amber'}`}>{b.kyc_status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="admin-btn sm primary" onClick={() => updateKyc(b, 'approved')}>Approve</button>
                      <button type="button" className="admin-btn sm danger" onClick={() => updateKyc(b, 'rejected')}>Reject</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head"><h3>B2B RFQs, Samples, Private Label, Manufacturing &amp; Export Requests</h3></div>
        {requests.length === 0 ? (
          <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No B2B enquiries submitted yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Ref / Type</th><th>Business &amp; Request</th><th>Quote (₹/kg)</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.id}</b><div><span className="admin-pill">{r.request_type}</span></div></td>
                    <td><b>{r.title}</b><div style={{ fontSize: 11.5, color: '#77685e' }}>{r.business_name} · {r.contact_email}</div></td>
                    <td>
                      <input
                        type="number"
                        style={{ width: 90, padding: '5px 8px', borderRadius: 6, border: '1px solid #d9cec0' }}
                        placeholder="520"
                        value={quoteRates[r.id] ?? r.quoted_rate ?? ''}
                        onChange={(e) => setQuoteRates({ ...quoteRates, [r.id]: e.target.value })}
                      />
                    </td>
                    <td><span className={`admin-pill ${r.status === 'Approved' || r.status === 'Quoted' ? 'green' : 'amber'}`}>{r.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="admin-btn sm primary" onClick={() => updateRequest(r, 'Quoted')}>Send Quote</button>
                        <button type="button" className="admin-btn sm" onClick={() => updateRequest(r, 'Approved')}>Approve</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/* ==========================================================================
   7. CREATOR MANAGEMENT
   ========================================================================== */
export function AdminCreators({ setToast }) {
  const [creators, setCreators] = useState([]);
  const load = async () => {
    const res = await adminFetch('/api/admin/creators');
    setCreators(res.creators || []);
  };
  useEffect(() => { load(); }, []);

  const updateCreator = async (c, approvalStatus) => {
    await adminFetch(`/api/admin/creators/${encodeURIComponent(c.id)}`, { method: 'PATCH', body: { approvalStatus } });
    setToast(`Creator ${c.name} marked ${approvalStatus}. Live in Customer Marketplace.`);
    load();
  };

  return (
    <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Creator</th><th>Speciality</th><th>Commission</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {creators.map((c) => (
              <tr key={c.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img src={c.avatar} alt={c.name} className="admin-thumb" />
                    <div><b>{c.name}</b><div style={{ fontSize: 11, color: '#77685e' }}>{c.handle} · {c.location}</div></div>
                  </div>
                </td>
                <td>{c.speciality}</td>
                <td>{c.commission_rate}%</td>
                <td><span className={`admin-pill ${c.approval_status === 'approved' ? 'green' : c.approval_status === 'rejected' ? 'red' : 'amber'}`}>{c.approval_status}</span></td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="admin-btn sm primary" onClick={() => updateCreator(c, 'approved')}>Approve</button>
                    <button type="button" className="admin-btn sm danger" onClick={() => updateCreator(c, 'rejected')}>Reject</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ==========================================================================
   8. CUSTOM BLENDS & FORMULATIONS
   ========================================================================== */
export function AdminBlends({ setToast }) {
  const [blends, setBlends] = useState([]);
  const load = async () => {
    const res = await adminFetch('/api/admin/blends');
    setBlends(res.blends || []);
  };
  useEffect(() => { load(); }, []);

  const updateBlend = async (b, patch) => {
    await adminFetch(`/api/admin/blends/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: patch });
    setToast(`Blend "${b.blend_name}" updated.`);
    load();
  };

  return (
    <div className="admin-panel">
      <div className="admin-panel-head"><h3>Submitted Custom Blends &amp; Formulations</h3></div>
      {blends.length === 0 ? (
        <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No Blend Lab submissions recorded yet.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Blend</th><th>Owner</th><th>Composition (Read-Only)</th><th>Status</th><th>Production</th></tr></thead>
            <tbody>
              {blends.map((b) => (
                <tr key={b.id}>
                  <td><b>{b.blend_name}</b><div style={{ fontSize: 11, color: '#8a7b70' }}>{b.id} · {b.total_grams}g · {inr(b.price)}</div></td>
                  <td>{b.owner_name} ({b.owner_type})</td>
                  <td style={{ fontSize: 12 }}>{(b.composition || []).map((i) => `${i.name} ${i.grams}g`).join(', ') || '—'}</td>
                  <td><span className={`admin-pill ${b.approval_status === 'approved' ? 'green' : 'amber'}`}>{b.approval_status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="admin-btn sm primary" onClick={() => updateBlend(b, { approvalStatus: 'approved', productionStatus: 'In Production' })}>Approve &amp; Produce</button>
                      <button type="button" className="admin-btn sm" onClick={() => updateBlend(b, { productionStatus: 'Completed' })}>Complete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   9. PAYMENTS & REFUNDS
   ========================================================================== */
export function AdminPayments({ setToast }) {
  const [payments, setPayments] = useState([]);
  const load = async () => {
    const res = await adminFetch('/api/admin/payments');
    setPayments(res.payments || []);
  };
  useEffect(() => { load(); }, []);

  const updatePayment = async (p, patch) => {
    await adminFetch(`/api/admin/payments/${encodeURIComponent(p.id)}`, { method: 'PATCH', body: patch });
    setToast(`Transaction ${p.id} updated.`);
    load();
  };

  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <h3>Payments, Transactions &amp; Refunds</h3>
        <span className="admin-pill amber">Live Gateway Webhook Pending Credentials</span>
      </div>
      {payments.length === 0 ? (
        <p style={{ fontSize: 13, color: '#77685e', margin: 0 }}>No payment transactions recorded yet.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Txn ID</th><th>Order</th><th>Customer</th><th>Amount</th><th>Method</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.id}</b></td>
                  <td>{p.order_id}</td>
                  <td>{p.customer_name}</td>
                  <td><b>{inr(p.amount)}</b></td>
                  <td>{p.method}</td>
                  <td><span className={`admin-pill ${p.status === 'Successful' ? 'green' : p.status === 'Refunded' ? 'red' : 'amber'}`}>{p.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="admin-btn sm primary" onClick={() => updatePayment(p, { status: 'Successful' })}>Verify Paid</button>
                      <button type="button" className="admin-btn sm danger" onClick={() => updatePayment(p, { status: 'Refunded', refundStatus: 'Refunded', refundAmount: p.amount })}>Mark Refunded</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   10. QUALITY & TRACEABILITY (BATCHES & COA UPLOADS)
   ========================================================================== */
export function AdminQuality({ setToast }) {
  const [batches, setBatches] = useState([]);
  const [form, setForm] = useState({ batchCode: '', productName: 'Garam Masala', origin: 'Idukki, Kerala', grade: 'Grade-A', expiryDate: '2027-12-31', moistureResult: '7.3%', microStatus: 'PASS · NABL Lab' });

  const load = async () => {
    const res = await adminFetch('/api/admin/batches');
    setBatches(res.batches || []);
  };
  useEffect(() => { load(); }, []);

  const createBatch = async (e) => {
    e.preventDefault();
    if (!form.batchCode.trim()) return;
    try {
      await adminFetch('/api/admin/batches', { method: 'POST', body: form });
      setForm({ ...form, batchCode: '' });
      setToast('Batch record created.');
      load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const attachCoa = async (batch, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const batchCode = batch.batch_code || String(batch.id || 'coa');
      const up = await uploadAdminFile(file, {
        bucket: 'coa-documents',
        folder: batchCode,
        path: buildBatchCoaPath(batchCode, extractFileExtension(file, 'pdf')),
      });
      await adminFetch(`/api/admin/batches/${batch.id}`, { method: 'PATCH', body: { coaUrl: up.url, coaFilename: file.name, qualityStatus: 'Approved' } });
      setToast(`COA attached to ${batch.batch_code} and linked to Customer Portal.`);
      load();
    } catch (err) {
      setToast(err.message);
    }
  };

  return (
    <>
      <form className="admin-panel" onSubmit={createBatch}>
        <div className="admin-panel-head"><h3>Create Quality Batch / Lot Record</h3></div>
        <div className="admin-form-grid">
          <div className="admin-field"><label>Batch Code *</label><input placeholder="BL-LOT-2612-01" value={form.batchCode} onChange={(e) => setForm({ ...form, batchCode: e.target.value })} required /></div>
          <div className="admin-field"><label>Product Name *</label><input value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} required /></div>
          <div className="admin-field"><label>Origin</label><input value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} /></div>
          <div className="admin-field"><label>Expiry Date</label><input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></div>
        </div>
        <button type="submit" className="admin-btn primary" style={{ marginTop: 12 }}><Plus size={14} /> Add Batch Record</button>
      </form>

      <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Batch / Lot</th><th>Product &amp; Origin</th><th>Lab Parameters</th><th>COA Document</th><th>Status</th></tr></thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td><b>{b.batch_code}</b><div style={{ fontSize: 11, color: '#8a7b70' }}>Exp {b.expiry_date}</div></td>
                  <td><b>{b.product_name}</b><div style={{ fontSize: 11, color: '#77685e' }}>{b.origin}</div></td>
                  <td style={{ fontSize: 12 }}>{b.moisture_result} · {b.micro_status}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {b.coa_url ? <a href={resolveMediaUrl(b.coa_url, { bucket: 'coa-documents' })} target="_blank" rel="noreferrer" className="admin-btn sm"><Download size={12} /> View COA</a> : null}
                      <label className="admin-btn sm"><Upload size={12} /> Upload COA<input type="file" accept=".pdf,image/*" style={{ display: 'none' }} onChange={(e) => attachCoa(b, e)} /></label>
                    </div>
                  </td>
                  <td><span className="admin-pill green">{b.quality_status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ==========================================================================
   12. THREE-PANEL SUPPORT INBOX (LIST · CONVERSATION · CUSTOMER CONTEXT)
   ========================================================================== */
export function AdminSupport({ setToast }) {
  const [tickets, setTickets] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [notes, setNotes] = useState('');

  const load = async () => {
    const res = await adminFetch('/api/admin/support');
    const list = res.tickets || [];
    setTickets(list);
    if (!selectedId && list[0]) {
      setSelectedId(list[0].id);
      setNotes(list[0].internal_notes || '');
    }
  };
  useEffect(() => { load(); }, []);

  const filtered = tickets.filter((t) => {
    const stOk = statusFilter === 'All' || t.status === statusFilter;
    const chOk = channelFilter === 'ALL' || t.source === channelFilter;
    return stOk && chOk;
  });

  const active = filtered.find((t) => t.id === selectedId) || filtered[0] || null;

  const updateTicket = async (statusOverride) => {
    if (!active) return;
    await adminFetch(`/api/admin/support/${encodeURIComponent(active.id)}`, {
      method: 'PATCH',
      body: {
        status: statusOverride || active.status,
        replyText: replyText.trim(),
        internalNotes: notes,
      },
    });
    setReplyText('');
    setToast(`Ticket ${active.id} updated.`);
    await load();
  };

  return (
    <div className="adm-dashboard">
      <div className="adm-intro-bar">
        <div>
          <span className="adm-eyebrow">SERVICE DESK</span>
          <h1>Support Centre</h1>
          <p>Unified D2C &amp; B2B inbox with conversation history, internal notes, and order context.</p>
        </div>
        <div className="adm-seg-group">
          {['ALL', 'D2C', 'B2B'].map((ch) => (
            <button key={ch} type="button" className={channelFilter === ch ? 'active' : ''} onClick={() => setChannelFilter(ch)}>{ch}</button>
          ))}
        </div>
      </div>

      <div className="cs-tabs">
        {['All', 'New', 'In progress', 'Waiting for customer', 'Resolved'].map((st) => (
          <button key={st} type="button" className={statusFilter === st ? 'active' : ''} onClick={() => setStatusFilter(st)}>
            {st} <span>{st === 'All' ? tickets.length : tickets.filter((t) => t.status === st).length}</span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="adm-card">
          <div className="adm-empty-banner compact">No support tickets match the selected filter.</div>
        </div>
      ) : (
        <div className="adm-support-grid">
          {/* LEFT: TICKET LIST */}
          <div className="adm-card" style={{ padding: 10 }}>
            {filtered.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => { setSelectedId(t.id); setNotes(t.internal_notes || ''); }}
                style={{
                  width: '100%', textAlign: 'left', padding: 10, borderRadius: 10, marginBottom: 6,
                  border: active?.id === t.id ? '1px solid #B64B35' : '1px solid #EFE7DC',
                  background: active?.id === t.id ? '#FDF6F3' : '#FFFFFF', cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                  <b style={{ fontSize: 12.5 }}>{t.subject}</b>
                  <span className="admin-pill">{t.source}</span>
                </div>
                <div style={{ fontSize: 11.5, color: '#7D6E63' }}>{t.name || t.email}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#A89A8C', marginTop: 4 }}>
                  <span>{t.status}</span>
                  <span>{t.created_at.slice(0, 10)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* CENTRE: CONVERSATION */}
          {active && (
            <div className="adm-card">
              <div className="adm-card-head">
                <div>
                  <span className="adm-eyebrow">{active.id} · {active.category}</span>
                  <h2>{active.subject}</h2>
                </div>
                <span className="admin-pill amber">{active.status}</span>
              </div>
              <div style={{ background: '#F8F5EF', padding: 12, borderRadius: 10, fontSize: 13, marginBottom: 12 }}>
                <b>{active.name || 'Customer'}</b> <span style={{ fontSize: 11, color: '#7D6E63' }}>({active.created_at.slice(0, 16).replace('T', ' ')})</span>
                <p style={{ margin: '6px 0 0' }}>{active.message}</p>
              </div>
              {(active.replies || []).map((r, i) => (
                <div key={i} style={{ background: '#FFFFFF', border: '1px solid #E9E0D5', padding: 10, borderRadius: 10, fontSize: 12.5, marginBottom: 8 }}>
                  <b>{r.author || r.sender || 'Blendsy Support'}</b> <span style={{ fontSize: 11, color: '#8C7D70' }}>{r.at?.slice(0, 16).replace('T', ' ')}</span>
                  <p style={{ margin: '4px 0 0' }}>{r.text || r.message}</p>
                </div>
              ))}
              <textarea
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply to the customer..."
                style={{ width: '100%', borderRadius: 10, border: '1px solid #E9E0D5', padding: 10, fontSize: 13, marginTop: 8 }}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <button type="button" className="admin-btn sm primary" onClick={() => updateTicket('Resolved')}>Reply &amp; Resolve</button>
                <button type="button" className="admin-btn sm" onClick={() => updateTicket('Waiting for customer')}>Waiting for Customer</button>
                <button type="button" className="admin-btn sm" onClick={() => updateTicket('In progress')}>Mark In Progress</button>
              </div>
            </div>
          )}

          {/* RIGHT: CUSTOMER & ORDER CONTEXT */}
          {active && (
            <div className="adm-card">
              <span className="adm-eyebrow">CUSTOMER CONTEXT</span>
              <h3 style={{ margin: '4px 0 10px' }}>{active.name || 'Customer'}</h3>
              <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 6, color: '#5b4d45' }}>
                <div><b>Email:</b> {active.email}</div>
                <div><b>Channel:</b> {active.source}</div>
                <div><b>Priority:</b> {active.priority}</div>
                {active.reference_id && <div><b>Reference / Order:</b> {active.reference_id}</div>}
                <div><b>Opened:</b> {active.created_at.slice(0, 16).replace('T', ' ')}</div>
              </div>
              <div className="admin-field" style={{ marginTop: 12 }}>
                <label>Internal Admin Notes</label>
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Visible only to BLENDSY staff..." />
              </div>
              <button type="button" className="admin-btn sm" style={{ marginTop: 8, width: '100%' }} onClick={() => updateTicket(active.status)}>
                Save Internal Notes
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   13. OFFERS & CAMPAIGNS
   ========================================================================== */
export function AdminOffers({ setToast }) {
  const [offers, setOffers] = useState([]);
  const [form, setForm] = useState({ code: '', title: '', discountType: 'percent', discountValue: '15', minOrderValue: '299' });
  const load = async () => setOffers((await adminFetch('/api/admin/offers')).offers || []);
  useEffect(() => { load(); }, []);

  const createOffer = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/api/admin/offers', { method: 'POST', body: form });
      setForm({ code: '', title: '', discountType: 'percent', discountValue: '15', minOrderValue: '299' });
      setToast('Offer created and live at Customer Checkout.');
      load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const toggleOffer = async (o) => {
    await adminFetch(`/api/admin/offers/${o.id}`, { method: 'PATCH', body: { active: !o.active } });
    load();
  };

  return (
    <>
      <form className="admin-panel" onSubmit={createOffer}>
        <div className="admin-panel-head"><h3>Create Discount Code</h3></div>
        <div className="admin-form-grid">
          <div className="admin-field"><label>Code *</label><input placeholder="SPICE15" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required /></div>
          <div className="admin-field"><label>Title</label><input placeholder="Festive 15% Off" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="admin-field"><label>Discount Value *</label><input type="number" min="1" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} required /></div>
          <div className="admin-field"><label>Min Order (₹)</label><input type="number" min="0" value={form.minOrderValue} onChange={(e) => setForm({ ...form, minOrderValue: e.target.value })} /></div>
        </div>
        <button type="submit" className="admin-btn primary" style={{ marginTop: 12 }}><Plus size={14} /> Create Offer</button>
      </form>
      <div className="admin-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Title</th><th>Discount</th><th>Min Order</th><th>Uses</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {offers.map((o) => (
                <tr key={o.id}>
                  <td><b>{o.code}</b></td>
                  <td>{o.title}</td>
                  <td>{o.discount_type === 'fixed' ? inr(o.discount_value) : `${o.discount_value}%`}</td>
                  <td>{inr(o.min_order_value)}</td>
                  <td>{o.used_count} / {o.max_uses}</td>
                  <td><span className={`admin-pill ${o.active ? 'green' : 'amber'}`}>{o.active ? 'Active' : 'Paused'}</span></td>
                  <td><button type="button" className="admin-btn sm" onClick={() => toggleOffer(o)}>{o.active ? 'Deactivate' : 'Activate'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ==========================================================================
   14. REPORTS & CSV EXPORT
   ========================================================================== */
export function AdminReports({ setToast }) {
  const [data, setData] = useState(null);
  useEffect(() => { adminFetch('/api/admin/dashboard').then(setData).catch((e) => setToast(e.message)); }, []);
  if (!data) return <div className="admin-panel">Loading reports...</div>;
  return (
    <div className="admin-panel">
      <div className="admin-panel-head">
        <h3>Business Performance &amp; Export</h3>
        <a href="/api/admin/reports/export.csv" className="admin-btn primary">
          <Download size={14} /> Export Orders CSV
        </a>
      </div>
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card"><span>Total Revenue</span><b>{inr(data.revenue.totalRevenue)}</b></div>
        <div className="admin-kpi-card"><span>D2C Revenue</span><b>{inr(data.revenue.d2cRevenue)}</b></div>
        <div className="admin-kpi-card"><span>B2B Revenue</span><b>{inr(data.revenue.b2bRevenue)}</b></div>
        <div className="admin-kpi-card"><span>Total Orders</span><b>{data.counts.totalOrders}</b></div>
      </div>
      <p style={{ fontSize: 12.5, color: '#77685e' }}>All report numbers and CSV exports are generated live from the SQLite database.</p>
    </div>
  );
}

/* ==========================================================================
   15. SETTINGS, ADMIN USERS & AUDIT LOGS
   ========================================================================== */
export function AdminSettings({ admin, setToast, viewMode = 'settings' }) {
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logSearch, setLogSearch] = useState('');
  const [newAdmin, setNewAdmin] = useState({ name: '', email: '', password: '', role: 'ops' });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [prefs, setPrefs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('blendsy-admin-prefs') || 'null') || {
        storeName: 'BLENDSY Spice Studio',
        supportEmail: 'care@blendsy.in',
        lowStockAlerts: true,
        orderEmailAlerts: true,
        b2bKycAlerts: true,
      };
    } catch {
      return { storeName: 'BLENDSY Spice Studio', supportEmail: 'care@blendsy.in', lowStockAlerts: true, orderEmailAlerts: true, b2bKycAlerts: true };
    }
  });

  const load = async () => {
    try {
      const [res, setRes] = await Promise.all([
        adminFetch('/api/admin/users'),
        adminFetch('/api/admin/settings').catch(() => null),
      ]);
      setUsers(res.users || res.admins || []);
      setLogs(res.logs || []);
      if (setRes?.settings?.general && typeof setRes.settings.general === 'object') {
        setPrefs((prev) => {
          const merged = { ...prev, ...setRes.settings.general };
          localStorage.setItem('blendsy-admin-prefs', JSON.stringify(merged));
          return merged;
        });
      }
    } catch {
      // Non-super-admin staff retains graceful empty state if /api/admin/users is restricted
    }
  };
  useEffect(() => { load(); }, [viewMode]);

  const savePrefs = async (e) => {
    e.preventDefault();
    localStorage.setItem('blendsy-admin-prefs', JSON.stringify(prefs));
    try {
      await adminFetch('/api/admin/settings', {
        method: 'PATCH',
        body: { key: 'general', value: prefs },
      });
      setToast('Administrative configuration saved.');
    } catch (err) {
      setToast(err.message || 'Could not save settings to server.');
    }
  };

  const createAdmin = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/api/admin/users', { method: 'POST', body: newAdmin });
      setNewAdmin({ name: '', email: '', password: '', role: 'ops' });
      setToast('Staff admin account created.');
      load();
    } catch (err) {
      setToast(err.message);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await adminFetch('/api/admin/auth/change-password', { method: 'POST', body: pwForm });
      setPwForm({ currentPassword: '', newPassword: '' });
      setToast('Password updated securely.');
    } catch (err) {
      setToast(err.message);
    }
  };

  if (viewMode === 'logs') {
    const filteredLogs = logs.filter((l) =>
      `${l.action || ''} ${l.admin_email || ''} ${l.entity_type || ''} ${l.entity_id || ''}`
        .toLowerCase()
        .includes(logSearch.trim().toLowerCase())
    );
    return (
      <div className="admin-panel">
        <div className="admin-panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3>Activity &amp; Audit Log ({filteredLogs.length})</h3>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#77685e' }}>
              Chronological record of admin logins, user actions, and administrative changes.
            </p>
          </div>
          <input
            type="search"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Filter by user, action, entity..."
            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #dfd4c5', fontSize: 12.5, minWidth: 220 }}
          />
        </div>
        {filteredLogs.length === 0 ? (
          <div style={{ padding: '20px 0', fontSize: 13, color: '#77685e' }}>No matching activity records found.</div>
        ) : (
          filteredLogs.map((l) => (
            <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '9px 0', borderBottom: '1px solid #f0e8dc', fontSize: 12.5 }}>
              <span>
                <b>{l.action}</b> by <span style={{ color: '#633d2d' }}>{l.admin_email}</span> · {l.entity_type} #{l.entity_id}
              </span>
              <span style={{ color: '#8a7b70', whiteSpace: 'nowrap', fontSize: 11.5 }}>
                {l.created_at ? l.created_at.slice(0, 19).replace('T', ' ') : ''}
              </span>
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <>
      <div className="admin-grid-2">
        <form className="admin-panel" onSubmit={savePrefs}>
          <div className="admin-panel-head"><h3>General &amp; Notification Settings</h3></div>
          <div className="admin-form-grid">
            <div className="admin-field wide">
              <label>Storefront Name</label>
              <input value={prefs.storeName} onChange={(e) => setPrefs({ ...prefs, storeName: e.target.value })} />
            </div>
            <div className="admin-field wide">
              <label>Operations Support Email</label>
              <input type="email" value={prefs.supportEmail} onChange={(e) => setPrefs({ ...prefs, supportEmail: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12, fontSize: 13 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={prefs.lowStockAlerts} onChange={(e) => setPrefs({ ...prefs, lowStockAlerts: e.target.checked })} />
              Low-stock spice &amp; SKU reorder alerts
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={prefs.orderEmailAlerts} onChange={(e) => setPrefs({ ...prefs, orderEmailAlerts: e.target.checked })} />
              New order &amp; refund escalation notifications
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={prefs.b2bKycAlerts} onChange={(e) => setPrefs({ ...prefs, b2bKycAlerts: e.target.checked })} />
              B2B KYC &amp; creator application alerts
            </label>
          </div>
          <button type="submit" className="admin-btn primary" style={{ marginTop: 14 }}>Save Configuration</button>
        </form>

        <form className="admin-panel" onSubmit={changePassword}>
          <div className="admin-panel-head"><h3>Account &amp; Security ({admin.email})</h3></div>
          <div className="admin-form-grid">
            <div className="admin-field wide"><label>Current Password</label><input type="password" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} required /></div>
            <div className="admin-field wide"><label>New Password (min 8 chars)</label><input type="password" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} required /></div>
          </div>
          <button type="submit" className="admin-btn dark" style={{ marginTop: 12 }}><ShieldCheck size={14} /> Update Password</button>
        </form>
      </div>

      {admin.role === 'super_admin' && (
        <form className="admin-panel" onSubmit={createAdmin}>
          <div className="admin-panel-head"><h3>Create Staff Administrator</h3></div>
          <div className="admin-form-grid">
            <div className="admin-field"><label>Full Name *</label><input value={newAdmin.name} onChange={(e) => setNewAdmin({ ...newAdmin, name: e.target.value })} required /></div>
            <div className="admin-field"><label>Email *</label><input type="email" value={newAdmin.email} onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })} required /></div>
            <div className="admin-field"><label>Password (8+ chars) *</label><input type="password" value={newAdmin.password} onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })} required /></div>
            <div className="admin-field">
              <label>Role</label>
              <select value={newAdmin.role} onChange={(e) => setNewAdmin({ ...newAdmin, role: e.target.value })}>
                <option value="ops">Operations</option>
                <option value="catalog">Catalogue Manager</option>
                <option value="support">Support Desk</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
          </div>
          <button type="submit" className="admin-btn primary" style={{ marginTop: 12 }}><Plus size={14} /> Add Administrator</button>
        </form>
      )}

      {users.length > 0 && (
        <div className="admin-panel">
          <div className="admin-panel-head"><h3>Authorised Administrators ({users.length})</h3></div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last Login</th><th>Status</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.name}</b></td>
                    <td>{u.email}</td>
                    <td><span className="admin-pill">{u.role}</span></td>
                    <td style={{ fontSize: 12 }}>{u.last_login_at ? u.last_login_at.slice(0, 16).replace('T', ' ') : 'Never'}</td>
                    <td><span className="admin-pill green">{u.active ? 'Active' : 'Disabled'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
