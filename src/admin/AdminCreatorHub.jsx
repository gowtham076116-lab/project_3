import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Edit3,
  Eye,
  Film,
  Globe,
  LayoutGrid,
  Mail,
  MessageSquare,
  Package,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { adminFetch, fmtDate, inr, uploadAdminFile } from './adminApi';
import { AnimatedMetric, EChartBox } from './AdminCharts';

const CATEGORIES = [
  'Regional & Traditional',
  'Signature Masalas',
  'Everyday Cooking',
  'Experimental & Fusion',
  'Whole Spices',
  'Ground Spices',
  'Seasonings',
];

function badgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (['published', 'approved', 'active', 'accepted'].includes(s)) return 'success';
  if (['rejected', 'deactivated', 'revoked'].includes(s)) return 'danger';
  if (['changes requested', 'under review', 'pending', 'invited', 'info_requested'].includes(s)) return 'warning';
  return '';
}

export function AdminCreatorHub({ setToast }) {
  // Overview MUST be the default landing page when Admin opens Creators!
  const [section, setSection] = useState('overview'); // 'overview' | 'directory' | 'submissions' | 'applications' | 'analytics'
  const [range, setRange] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [overview, setOverview] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Directory filters & pagination
  const [dirSearch, setDirSearch] = useState('');
  const [dirStatus, setDirStatus] = useState('ALL');
  const [dirSort, setDirSort] = useState('sales');
  const [dirPage, setDirPage] = useState(1);
  const PAGE_SIZE = 8;

  // Submission queue filter
  const [subFilter, setSubFilter] = useState('ALL');

  // Modals
  const [addCreatorModal, setAddCreatorModal] = useState(false);
  const [newCreator, setNewCreator] = useState({
    name: '',
    email: '',
    speciality: 'Regional Indian Masalas',
    location: 'Bengaluru',
    bio: '',
    sendInvite: true,
    verifiedEmail: true,
    initialPassword: '',
  });
  const [issuedInvite, setIssuedInvite] = useState(null); // { email, inviteToken }
  const [selectedCreator, setSelectedCreator] = useState(null);
  const [reviewItem, setReviewItem] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadAll = async (r = range, s = customStart, e = customEnd) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range: r });
      if (r === 'custom' && s && e) {
        qs.set('startDate', s);
        qs.set('endDate', e);
      }
      const [ov, sq] = await Promise.all([
        adminFetch(`/api/admin/creators/overview?${qs.toString()}`),
        adminFetch('/api/admin/creators/submissions'),
      ]);
      setOverview(ov);
      setSubmissions(sq.submissions || []);
    } catch (err) {
      setToast?.(err.message || 'Failed to load Creator Marketplace Hub.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [range]);

  const directory = overview?.creatorDirectory || [];

  const filteredDirectory = useMemo(() => {
    const list = directory.filter((c) => {
      if (dirStatus === 'VERIFIED' && !c.verifiedEmail) return false;
      if (dirStatus === 'ACTIVE' && c.accountStatus !== 'active') return false;
      if (dirStatus === 'DEACTIVATED' && c.accountStatus !== 'deactivated') return false;
      if (dirStatus === 'INVITED' && c.invitationStatus !== 'invited') return false;
      if (dirSearch.trim()) {
        const q = dirSearch.trim().toLowerCase();
        if (!`${c.name} ${c.email} ${c.handle} ${c.speciality} ${c.location}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (dirSort === 'sales') sorted.sort((a, b) => b.totalSales - a.totalSales);
    else if (dirSort === 'views') sorted.sort((a, b) => b.views - a.views);
    else if (dirSort === 'products') sorted.sort((a, b) => b.publishedCount - a.publishedCount);
    else if (dirSort === 'newest') sorted.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return sorted;
  }, [directory, dirSearch, dirStatus, dirSort]);

  const totalPages = Math.max(1, Math.ceil(filteredDirectory.length / PAGE_SIZE));
  const pagedDirectory = filteredDirectory.slice((dirPage - 1) * PAGE_SIZE, dirPage * PAGE_SIZE);

  const filteredSubs = useMemo(
    () => submissions.filter((s) => subFilter === 'ALL' || s.status === subFilter),
    [submissions, subFilter]
  );

  // Actions
  const handleAddCreator = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminFetch('/api/admin/creators', {
        method: 'POST',
        body: newCreator,
      });
      if (res.inviteToken) {
        setIssuedInvite({ email: res.email, inviteToken: res.inviteToken });
      }
      setToast?.(`Creator account added for ${newCreator.name}.`);
      setAddCreatorModal(false);
      setNewCreator({
        name: '',
        email: '',
        speciality: 'Regional Indian Masalas',
        location: 'Bengaluru',
        bio: '',
        sendInvite: true,
        verifiedEmail: true,
        initialPassword: '',
      });
      await loadAll();
    } catch (err) {
      setToast?.(err.message);
    } finally {
      setSaving(false);
    }
  };

  const sendCreatorInvite = async (c) => {
    try {
      const res = await adminFetch(`/api/admin/creators/${encodeURIComponent(c.id)}/invite`, { method: 'POST' });
      setIssuedInvite({ email: c.email, inviteToken: res.inviteToken });
      setToast?.(`Invitation sent to ${c.email}.`);
      await loadAll();
    } catch (err) {
      setToast?.(err.message);
    }
  };

  const updateCreatorRecord = async (cid, patch, msg) => {
    try {
      await adminFetch(`/api/admin/creators/${encodeURIComponent(cid)}`, {
        method: 'PATCH',
        body: patch,
      });
      setToast?.(msg || 'Creator updated.');
      if (selectedCreator?.id === cid) setSelectedCreator(null);
      await loadAll();
    } catch (err) {
      setToast?.(err.message);
    }
  };

  const openReview = (sub) => {
    setReviewItem({
      ...sub,
      editName: sub.name,
      editDescription: sub.description,
      editCategory: sub.category,
      editPrice: String(sub.approvedPrice ?? sub.suggestedPrice ?? 249),
      editImages: sub.images?.length ? [...sub.images] : ['/products/garam masala.png'],
      editVideoUrl: sub.videoUrl || '',
      editFeedback: sub.adminFeedback || '',
      editRejection: sub.rejectionReason || '',
    });
  };

  const replaceReviewImage = async (file) => {
    if (!file || !reviewItem) return;
    try {
      const res = await uploadAdminFile(file, { bucket: 'product-images', folder: 'creators' });
      setReviewItem((r) => ({ ...r, editImages: [res.url, ...(r.editImages || []).slice(1)] }));
      setToast?.('Approved product image uploaded.');
    } catch (e) {
      setToast?.(e.message);
    }
  };

  const submitReviewAction = async (nextStatus) => {
    if (!reviewItem) return;
    if (nextStatus === 'Changes Requested' && !reviewItem.editFeedback.trim()) {
      setToast?.('Please enter feedback comments for the creator.');
      return;
    }
    if (nextStatus === 'Rejected' && !reviewItem.editRejection.trim()) {
      setToast?.('Please provide a rejection reason.');
      return;
    }
    setSaving(true);
    try {
      await adminFetch(`/api/admin/creators/submissions/${reviewItem.id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          name: reviewItem.editName,
          description: reviewItem.editDescription,
          category: reviewItem.editCategory,
          approvedPrice: Number(reviewItem.editPrice),
          images: reviewItem.editImages,
          videoUrl: reviewItem.editVideoUrl,
          adminFeedback: reviewItem.editFeedback,
          rejectionReason: reviewItem.editRejection,
        },
      });
      setToast?.(
        nextStatus === 'Published'
          ? `"${reviewItem.editName}" published to the live Blendsy catalogue!`
          : `Submission marked as ${nextStatus}.`
      );
      setReviewItem(null);
      await loadAll();
    } catch (err) {
      setToast?.(err.message);
    } finally {
      setSaving(false);
    }
  };

  // ECharts configurations derived strictly from backend data
  const monthlyTrendOption = useMemo(() => {
    const m = overview?.charts?.monthlyTrend || [];
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Sales (₹)', 'Submissions', 'New Creators'], bottom: 0 },
      grid: { left: 48, right: 48, top: 24, bottom: 42 },
      xAxis: { type: 'category', data: m.map((x) => x.month) },
      yAxis: [
        { type: 'value', name: 'Sales (₹)' },
        { type: 'value', name: 'Count', minInterval: 1 },
      ],
      series: [
        {
          name: 'Sales (₹)',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { borderRadius: [6, 6, 0, 0], color: '#B64B35' },
          data: m.map((x) => x.sales),
        },
        {
          name: 'Submissions',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          itemStyle: { color: '#416B60' },
          data: m.map((x) => x.submissions),
        },
        {
          name: 'New Creators',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          itemStyle: { color: '#D98218' },
          data: m.map((x) => x.registrations),
        },
      ],
    };
  }, [overview]);

  const pipelineChartOption = useMemo(() => {
    const sb = overview?.charts?.statusBreakdown || [];
    return {
      tooltip: { trigger: 'item' },
      grid: { left: 115, right: 24, top: 14, bottom: 24 },
      xAxis: { type: 'value', minInterval: 1 },
      yAxis: { type: 'category', data: sb.map((x) => x.status) },
      series: [
        {
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { borderRadius: [0, 6, 6, 0], color: '#29201D' },
          data: sb.map((x) => x.count),
        },
      ],
    };
  }, [overview]);

  const productPerfChartOption = useMemo(() => {
    const prods = (overview?.platformAnalytics?.products || []).slice(0, 6);
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Views', 'Add to Cart', 'Sales'], bottom: 0 },
      grid: { left: 42, right: 20, top: 20, bottom: 44 },
      xAxis: { type: 'category', data: prods.map((p) => p.name.slice(0, 16)) },
      yAxis: { type: 'value', minInterval: 1 },
      series: [
        { name: 'Views', type: 'bar', data: prods.map((p) => p.views), itemStyle: { color: '#8C6D58', borderRadius: [4, 4, 0, 0] } },
        { name: 'Add to Cart', type: 'bar', data: prods.map((p) => p.addToCarts), itemStyle: { color: '#D98218', borderRadius: [4, 4, 0, 0] } },
        { name: 'Sales', type: 'bar', data: prods.map((p) => p.sales), itemStyle: { color: '#416B60', borderRadius: [4, 4, 0, 0] } },
      ],
    };
  }, [overview]);

  if (loading && !overview) {
    return <div className="admin-panel">Loading Creator Marketplace Administration...</div>;
  }

  const kpis = overview?.kpis || {};
  const plat = overview?.platformAnalytics || { overview: {}, funnel: [], commissions: {}, products: [] };

  const NAV_ITEMS = [
    { id: 'overview', label: 'Overview', Icon: LayoutGrid },
    { id: 'directory', label: `Creator Directory (${directory.length})`, Icon: Users },
    { id: 'submissions', label: `Product Submissions (${submissions.length})`, Icon: Package },
    { id: 'applications', label: `Creator Applications (${kpis.newApplications || 0})`, Icon: UserCheck },
    { id: 'analytics', label: 'Platform Analytics', Icon: BarChart3 },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Executive Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <span className="admin-eyebrow">CREATOR MARKETPLACE ADMINISTRATION</span>
          <h1 className="admin-page-title">Creator Management & Ecosystem</h1>
          <p className="admin-page-sub">
            Verify creator accounts, send cryptographic workspace invitations, moderate product submissions, and monitor real marketplace sales & commissions.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="admin-btn" onClick={() => setSection('submissions')}>
            <Package size={15} /> Review Queue ({kpis.pendingSubmissions || 0})
          </button>
          <button type="button" className="admin-btn primary" onClick={() => setAddCreatorModal(true)}>
            <UserPlus size={15} /> Add Verified Creator
          </button>
        </div>
      </div>

      {/* Issued Invitation Banner */}
      {issuedInvite && (
        <div className="admin-panel" style={{ margin: 0, background: '#f2f9f5', borderColor: '#bfe0cd', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <strong style={{ color: '#1f6a43' }}>Creator Invitation Issued for {issuedInvite.email}</strong>
            <div style={{ fontSize: 12.5, color: '#395c49', marginTop: 3 }}>
              Invitation Token: <code data-testid="issued-invite-token" style={{ background: '#fff', padding: '2px 8px', borderRadius: 6, fontWeight: 700 }}>{issuedInvite.inviteToken}</code>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="admin-btn sm"
              onClick={() => {
                navigator.clipboard?.writeText(issuedInvite.inviteToken);
                setToast?.('Invite token copied to clipboard.');
              }}
            >
              <Copy size={13} /> Copy Token
            </button>
            <button type="button" className="admin-btn sm" onClick={() => setIssuedInvite(null)}><X size={13} /></button>
          </div>
        </div>
      )}

      {/* 5-Section Marketplace Navigation Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <nav className="cm-nav-bar" aria-label="Creator management sections">
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`cm-nav-btn ${section === id ? 'active' : ''}`}
              onClick={() => setSection(id)}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </nav>

        {(section === 'overview' || section === 'analytics') && (
          <div className="adm-seg-group">
            {[
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: '90d', label: '90 Days' },
              { id: 'custom', label: 'Custom' },
            ].map((p) => (
              <button key={p.id} type="button" className={range === p.id ? 'active' : ''} onClick={() => setRange(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {range === 'custom' && (section === 'overview' || section === 'analytics') && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="date" className="admin-input" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
          <span>to</span>
          <input type="date" className="admin-input" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          <button type="button" className="admin-btn primary sm" onClick={() => loadAll('custom', customStart, customEnd)}>Apply Range</button>
        </div>
      )}

      {/* =====================================================================
          SECTION 1: DEFAULT CREATOR OVERVIEW DASHBOARD
         ===================================================================== */}
      {section === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* 8 Visually Rich KPI Cards */}
          <div className="cm-kpi-grid">
            {[
              { label: 'Total Creators', val: kpis.totalCreators || 0, fmt: 'number', desc: 'Registered marketplace profiles', Icon: Users, badge: null },
              { label: 'Active Creators', val: kpis.activeCreators || 0, fmt: 'number', desc: 'Approved & active workspace access', Icon: ShieldCheck, badge: 'Verified' },
              { label: 'Pending Applications', val: kpis.newApplications || 0, fmt: 'number', desc: 'Awaiting onboarding review', Icon: UserPlus, badge: kpis.newApplications > 0 ? 'Action needed' : 'Clear' },
              { label: 'Awaiting Review', val: kpis.pendingSubmissions || 0, fmt: 'number', desc: 'Submitted blends in moderation queue', Icon: Clock, badge: kpis.pendingSubmissions > 0 ? 'In queue' : 'Up to date' },
              { label: 'Approved Products', val: kpis.approvedProducts || 0, fmt: 'number', desc: 'Passed quality & pricing checks', Icon: CheckCircle2, badge: null },
              { label: 'Published Products', val: kpis.publishedProducts || 0, fmt: 'number', desc: 'Live in customer storefront', Icon: Globe, badge: 'Live' },
              { label: 'Total Creator Sales', val: kpis.totalCreatorSales || 0, fmt: 'inr', desc: 'Verified customer order revenue', Icon: TrendingUp, badge: `${kpis.revenueGrowthPct >= 0 ? '+' : ''}${kpis.revenueGrowthPct || 0}% vs prev` },
              { label: 'Creator Commissions', val: kpis.totalCommissions || 0, fmt: 'inr', desc: '15% partner revenue share accrued', Icon: Wallet, badge: null },
            ].map((card) => (
              <div key={card.label} className="cm-kpi-card">
                <div className="cm-kpi-top">
                  <div className="cm-kpi-icon"><card.Icon size={17} /></div>
                  {card.badge && <span className="admin-badge">{card.badge}</span>}
                </div>
                <div className="cm-kpi-val">
                  <AnimatedMetric value={card.val} format={card.fmt} />
                </div>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#241b16' }}>{card.label}</div>
                <div style={{ fontSize: 11.5, color: '#7b6b60' }}>{card.desc}</div>
              </div>
            ))}
          </div>

          {/* Real Charts Row */}
          <div className="admin-grid-2">
            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head">
                <div>
                  <h3>Creator Sales, Submissions & Growth Trend</h3>
                  <small style={{ color: '#77685e' }}>6-month real database trajectory</small>
                </div>
              </div>
              <EChartBox option={monthlyTrendOption} height={270} />
            </div>

            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head">
                <div>
                  <h3>Submission Pipeline Breakdown</h3>
                  <small style={{ color: '#77685e' }}>Products across all 7 moderation states</small>
                </div>
              </div>
              <EChartBox option={pipelineChartOption} height={270} />
            </div>
          </div>

          {/* Top 5 Creators & Top 5 Creator Products */}
          <div className="admin-grid-2">
            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head">
                <h3><Award size={16} style={{ verticalAlign: -2 }} /> Top 5 Performing Creators</h3>
                <button type="button" className="admin-btn sm" onClick={() => setSection('directory')}>Open Directory</button>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Creator</th>
                      <th>Live Blends</th>
                      <th>Views</th>
                      <th>Sales</th>
                      <th>Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview?.topCreators || []).map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                            <img src={c.avatar || '/products/image-10.jpg'} alt={c.name} className="admin-thumb" style={{ borderRadius: '50%' }} />
                            <div>
                              <div style={{ fontWeight: 600 }}>{c.name}</div>
                              <div style={{ fontSize: 11.5, color: '#77685e' }}>{c.handle}</div>
                            </div>
                          </div>
                        </td>
                        <td>{c.publishedCount} / {c.submissionsCount}</td>
                        <td>{c.views}</td>
                        <td><strong>{inr(c.totalSales)}</strong></td>
                        <td>{inr(c.totalCommission)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head">
                <h3><Sparkles size={16} style={{ verticalAlign: -2 }} /> Top 5 Creator Products</h3>
                <button type="button" className="admin-btn sm" onClick={() => setSection('analytics')}>Platform Analytics</button>
              </div>
              {(overview?.topCreatorProducts || []).length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: '#77685e', fontSize: 13 }}>
                  No published creator products with sales in this range yet.
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Views</th>
                        <th>Sales</th>
                        <th>Revenue</th>
                        <th>Conv.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.topCreatorProducts.map((p) => (
                        <tr key={p.productId}>
                          <td><strong>{p.name}</strong><div style={{ fontSize: 11.5, color: '#77685e' }}>{p.creatorName}</div></td>
                          <td>{p.views}</td>
                          <td>{p.sales}</td>
                          <td><strong>{inr(p.revenue)}</strong></td>
                          <td>{p.conversionRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Pending Admin Actions & Recent Creator Activities */}
          <div className="admin-grid-2">
            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head">
                <h3>Pending Admin Actions ({(overview?.pendingActions || []).length})</h3>
              </div>
              {(overview?.pendingActions || []).length === 0 ? (
                <div style={{ padding: 18, color: '#1f6a43', background: '#f1f8f3', borderRadius: 10, fontSize: 13 }}>
                  ✓ All creator applications and product submissions are reviewed.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {overview.pendingActions.slice(0, 6).map((pa) => (
                    <div key={pa.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '10px 12px', background: '#faf6f0', borderRadius: 9 }}>
                      <div style={{ minWidth: 0, flex: '1 1 200px', overflowWrap: 'anywhere', lineHeight: 1.45 }}>
                        <span className="admin-badge warning" style={{ marginRight: 8, marginBottom: 4 }}>{pa.kind}</span>
                        <strong>{pa.title}</strong>
                        <span style={{ fontSize: 12, color: '#77685e', marginLeft: 6, display: 'inline-block', maxWidth: '100%', overflowWrap: 'anywhere' }}>{pa.sub}</span>
                      </div>
                      <button
                        type="button"
                        className="admin-btn sm"
                        style={{ flexShrink: 0 }}
                        onClick={() => setSection(pa.kind === 'Creator Application' ? 'applications' : 'submissions')}
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head">
                <h3><Activity size={16} style={{ verticalAlign: -2 }} /> Recent Creator Activities</h3>
              </div>
              {(overview?.recentActivities || []).length === 0 ? (
                <div style={{ padding: 18, color: '#77685e', fontSize: 13 }}>No recent moderation transitions recorded yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {overview.recentActivities.slice(0, 6).map((act) => (
                    <div key={act.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '4px 10px', fontSize: 12.5, paddingBottom: 8, borderBottom: '1px solid #f0e8dc' }}>
                      <div style={{ minWidth: 0, flex: '1 1 200px', overflowWrap: 'anywhere', lineHeight: 1.45 }}>
                        <strong>{act.product_name}</strong> ({act.creator_name}) → <span className={`admin-badge ${badgeClass(act.to_status)}`}>{act.to_status}</span>
                      </div>
                      <span style={{ color: '#77685e', fontSize: 11.5, flexShrink: 0 }}>{fmtDate(act.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 2: CREATOR DIRECTORY & ACCESS MANAGEMENT
         ===================================================================== */}
      {section === 'directory' && (
        <div className="admin-panel" style={{ margin: 0 }}>
          <div className="admin-toolbar">
            <div className="admin-search">
              <Search size={15} />
              <input
                value={dirSearch}
                onChange={(e) => { setDirSearch(e.target.value); setDirPage(1); }}
                placeholder="Search creator name, verified email, speciality..."
              />
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="admin-input" value={dirStatus} onChange={(e) => { setDirStatus(e.target.value); setDirPage(1); }}>
                <option value="ALL">All Creators</option>
                <option value="VERIFIED">Verified Email Only</option>
                <option value="ACTIVE">Active Access</option>
                <option value="INVITED">Pending Invitation</option>
                <option value="DEACTIVATED">Deactivated / Revoked</option>
              </select>
              <select className="admin-input" value={dirSort} onChange={(e) => setDirSort(e.target.value)}>
                <option value="sales">Sort: Highest Sales</option>
                <option value="views">Sort: Most Views</option>
                <option value="products">Sort: Published Products</option>
                <option value="newest">Sort: Newest Registered</option>
              </select>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Creator</th>
                  <th>Verified Email & Invite</th>
                  <th>Joined / Last Login</th>
                  <th>Products</th>
                  <th>Views</th>
                  <th>Sales & Comm.</th>
                  <th>Access Status</th>
                  <th style={{ textAlign: 'right' }}>Manage Access</th>
                </tr>
              </thead>
              <tbody>
                {pagedDirectory.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <img src={c.avatar || '/products/image-10.jpg'} alt={c.name} className="admin-thumb" style={{ borderRadius: '50%' }} />
                        <div>
                          <div style={{ fontWeight: 600 }}>{c.name}</div>
                          <div style={{ fontSize: 11.5, color: '#77685e' }}>{c.speciality || c.handle}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: 12.5, fontWeight: 500 }}>{c.email || 'No email'}</div>
                      <div style={{ display: 'flex', gap: 5, marginTop: 3 }}>
                        <span className={`admin-badge ${c.verifiedEmail ? 'success' : 'warning'}`}>
                          {c.verifiedEmail ? '✓ Verified' : 'Unverified'}
                        </span>
                        <span className={`admin-badge ${badgeClass(c.invitationStatus)}`}>
                          Invite: {c.invitationStatus}
                        </span>
                      </div>
                    </td>
                    <td style={{ fontSize: 12, color: '#77685e' }}>
                      <div>Reg: {c.createdAt ? c.createdAt.slice(0, 10) : '—'}</div>
                      <div>Login: {c.lastLoginAt ? c.lastLoginAt.slice(0, 10) : 'Never'}</div>
                    </td>
                    <td><strong>{c.publishedCount}</strong> live / {c.submissionsCount}</td>
                    <td>{c.views}</td>
                    <td>
                      <strong>{inr(c.totalSales)}</strong>
                      <div style={{ fontSize: 11.5, color: '#77685e' }}>Comm: {inr(c.totalCommission)}</div>
                    </td>
                    <td>
                      <span className={`admin-badge ${badgeClass(c.accountStatus)}`}>{c.accountStatus}</span>
                      <div style={{ fontSize: 11, color: '#77685e', marginTop: 2 }}>{c.approvalStatus}</div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button type="button" className="admin-btn sm" onClick={() => setSelectedCreator(c)}>
                          <Eye size={13} /> Profile
                        </button>
                        {c.accountStatus === 'active' ? (
                          <button
                            type="button"
                            className="admin-btn sm"
                            style={{ color: '#a62b1c' }}
                            title="Revoke Creator Access (keeps D2C account)"
                            onClick={() => updateCreatorRecord(c.id, { accountStatus: 'deactivated' }, `Revoked creator access for ${c.name} (D2C customer account preserved).`)}
                          >
                            <UserX size={13} /> Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="admin-btn sm primary"
                            onClick={() => updateCreatorRecord(c.id, { accountStatus: 'active', approvalStatus: 'approved', verifyAndBind: true }, `Reactivated creator access for ${c.name}.`)}
                          >
                            <UserCheck size={13} /> Activate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, fontSize: 12.5 }}>
              <span>Page {dirPage} of {totalPages} ({filteredDirectory.length} creators)</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="admin-btn sm" disabled={dirPage <= 1} onClick={() => setDirPage((p) => p - 1)}>Previous</button>
                <button type="button" className="admin-btn sm" disabled={dirPage >= totalPages} onClick={() => setDirPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SECTION 3: PRODUCT SUBMISSION QUEUE
         ===================================================================== */}
      {section === 'submissions' && (
        <div className="admin-panel" style={{ margin: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {['ALL', 'Submitted', 'Under Review', 'Changes Requested', 'Approved', 'Published', 'Rejected', 'Draft'].map((st) => {
              const cnt = st === 'ALL' ? submissions.length : submissions.filter((s) => s.status === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  className={`admin-btn sm ${subFilter === st ? 'primary' : ''}`}
                  onClick={() => setSubFilter(st)}
                >
                  {st} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Creator</th>
                  <th>Category</th>
                  <th>Suggested</th>
                  <th>Approved Price</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubs.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <img src={s.images?.[0] || '/products/garam masala.png'} alt={s.name} className="admin-thumb" />
                        <div>
                          <div style={{ fontWeight: 600 }}>{s.name}</div>
                          <div style={{ fontSize: 11.5, color: '#77685e' }}>
                            {s.publishedProductId ? `Live Product #${s.publishedProductId}` : `Submission #${s.id}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{s.creatorName}</div>
                      <div style={{ fontSize: 11.5, color: '#77685e' }}>{s.creatorEmail}</div>
                    </td>
                    <td>{s.category}</td>
                    <td>{inr(s.suggestedPrice)}</td>
                    <td><strong>{s.approvedPrice != null ? inr(s.approvedPrice) : '—'}</strong></td>
                    <td style={{ fontSize: 12, color: '#77685e' }}>{fmtDate(s.createdAt)}</td>
                    <td><span className={`admin-badge ${badgeClass(s.status)}`}>{s.status}</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <button type="button" className="admin-btn sm primary" onClick={() => openReview(s)}>
                        <Edit3 size={13} /> Review & Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredSubs.length === 0 && (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28, color: '#77685e' }}>No creator product submissions match &ldquo;{subFilter}&rdquo;.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 4: CREATOR APPLICATIONS
         ===================================================================== */}
      {section === 'applications' && (
        <div className="admin-panel" style={{ margin: 0 }}>
          <div className="admin-panel-head">
            <h3>Creator Onboarding & Verification Queue</h3>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Verified Email</th>
                  <th>Speciality & Bio</th>
                  <th>Submitted</th>
                  <th>Application Status</th>
                  <th style={{ textAlign: 'right' }}>Review Actions</th>
                </tr>
              </thead>
              <tbody>
                {directory.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <img src={c.avatar || '/products/image-10.jpg'} alt={c.name} className="admin-thumb" style={{ borderRadius: '50%' }} />
                        <div>
                          <div style={{ fontWeight: 600 }}>{c.name}</div>
                          <div style={{ fontSize: 11.5, color: '#77685e' }}>{c.location || 'India'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>{c.email || '—'}</div>
                      <span className={`admin-badge ${c.verifiedEmail ? 'success' : 'warning'}`}>
                        {c.verifiedEmail ? 'Verified' : 'Unverified'}
                      </span>
                    </td>
                    <td style={{ maxWidth: 280 }}>
                      <div style={{ fontWeight: 500 }}>{c.speciality}</div>
                      <div style={{ fontSize: 12, color: '#77685e' }}>{c.bio?.slice(0, 80) || '—'}</div>
                    </td>
                    <td style={{ fontSize: 12, color: '#77685e' }}>{c.createdAt ? c.createdAt.slice(0, 10) : '—'}</td>
                    <td><span className={`admin-badge ${badgeClass(c.approvalStatus)}`}>{c.approvalStatus}</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="admin-btn sm primary"
                          onClick={() => updateCreatorRecord(c.id, { approvalStatus: 'approved', accountStatus: 'active', verifyAndBind: true, verifiedEmail: true }, `${c.name} approved & verified.`)}
                        >
                          Approve & Verify
                        </button>
                        {c.email && (
                          <button type="button" className="admin-btn sm" onClick={() => sendCreatorInvite(c)}>
                            Send Invite
                          </button>
                        )}
                        <button
                          type="button"
                          className="admin-btn sm"
                          onClick={() => updateCreatorRecord(c.id, { approvalStatus: 'info_requested' }, `Requested additional information from ${c.name}.`)}
                        >
                          Request Info
                        </button>
                        <button
                          type="button"
                          className="admin-btn sm"
                          style={{ color: '#a62b1c' }}
                          onClick={() => updateCreatorRecord(c.id, { approvalStatus: 'rejected', accountStatus: 'deactivated' }, `Rejected ${c.name}.`)}
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 5: PLATFORM ANALYTICS
         ===================================================================== */}
      {section === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cm-kpi-grid">
            <div className="cm-kpi-card">
              <div className="cm-kpi-top"><div className="cm-kpi-icon"><Eye size={17} /></div></div>
              <div className="cm-kpi-val"><AnimatedMetric value={plat.overview.views || 0} /></div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Total Creator Product Views</div>
              <div style={{ fontSize: 11.5, color: '#77685e' }}>{plat.overview.uniqueVisitors || 0} unique visitors</div>
            </div>
            <div className="cm-kpi-card">
              <div className="cm-kpi-top"><div className="cm-kpi-icon"><TrendingUp size={17} /></div></div>
              <div className="cm-kpi-val"><AnimatedMetric value={plat.overview.conversionRate || 0} format="pct" /></div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Creator Conversion Rate</div>
              <div style={{ fontSize: 11.5, color: '#77685e' }}>{plat.overview.addToCarts || 0} cart adds · {plat.overview.purchases || 0} orders</div>
            </div>
            <div className="cm-kpi-card">
              <div className="cm-kpi-top"><div className="cm-kpi-icon"><Sparkles size={17} /></div></div>
              <div className="cm-kpi-val"><AnimatedMetric value={plat.overview.engagementTotal || 0} /></div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Product Engagement</div>
              <div style={{ fontSize: 11.5, color: '#77685e' }}>Likes, wishlist saves & shares</div>
            </div>
            <div className="cm-kpi-card">
              <div className="cm-kpi-top"><div className="cm-kpi-icon"><Wallet size={17} /></div></div>
              <div className="cm-kpi-val"><AnimatedMetric value={plat.commissions.totalEarned || 0} format="inr" /></div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Commission Breakdown</div>
              <div style={{ fontSize: 11.5, color: '#77685e' }}>Pending: {inr(plat.commissions.pendingPayouts || 0)}</div>
            </div>
          </div>

          <div className="admin-grid-2">
            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head"><h3>Creator Product Funnel ({range})</h3></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 8 }}>
                {(() => {
                  const maxF = Math.max(1, ...(plat.funnel || []).map((f) => f.count));
                  return (plat.funnel || []).map((f) => (
                    <div key={f.stage}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
                        <span>{f.stage}</span>
                        <strong>{f.count}</strong>
                      </div>
                      <div style={{ height: 11, background: '#efe7dc', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.max(f.count > 0 ? 6 : 0, Math.round((f.count / maxF) * 100))}%`, background: '#B64B35', borderRadius: 99 }} />
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>

            <div className="admin-panel" style={{ margin: 0 }}>
              <div className="admin-panel-head"><h3>Product Views vs Cart vs Sales</h3></div>
              <EChartBox option={productPerfChartOption} height={250} empty={(plat.products || []).length === 0} />
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD VERIFIED CREATOR */}
      {addCreatorModal && (
        <div className="admin-modal-backdrop" onClick={() => setAddCreatorModal(false)}>
          <div className="admin-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>Add Verified Creator Account</h2>
              <button type="button" className="admin-icon-btn" onClick={() => setAddCreatorModal(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleAddCreator} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="admin-form-grid">
                <div className="admin-field">
                  <label>Creator Full Name *</label>
                  <input required value={newCreator.name} onChange={(e) => setNewCreator({ ...newCreator, name: e.target.value })} placeholder="Chef Meera Nair" />
                </div>
                <div className="admin-field">
                  <label>Verified Email Address *</label>
                  <input type="email" required value={newCreator.email} onChange={(e) => setNewCreator({ ...newCreator, email: e.target.value })} placeholder="meera@kitchen.in" />
                </div>
                <div className="admin-field">
                  <label>Spice Speciality</label>
                  <input value={newCreator.speciality} onChange={(e) => setNewCreator({ ...newCreator, speciality: e.target.value })} />
                </div>
                <div className="admin-field">
                  <label>Location</label>
                  <input value={newCreator.location} onChange={(e) => setNewCreator({ ...newCreator, location: e.target.value })} />
                </div>
                <div className="admin-field wide">
                  <label>Initial Account Password (optional — creates/links login immediately if 8+ chars)</label>
                  <input type="password" value={newCreator.initialPassword} onChange={(e) => setNewCreator({ ...newCreator, initialPassword: e.target.value })} placeholder="Leave blank if creator already has a customer account or will register via invite" />
                </div>
                <div className="admin-field wide">
                  <label>Creator Bio</label>
                  <textarea rows="2" value={newCreator.bio} onChange={(e) => setNewCreator({ ...newCreator, bio: e.target.value })} />
                </div>
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={newCreator.sendInvite} onChange={(e) => setNewCreator({ ...newCreator, sendInvite: e.target.checked })} />
                Generate & send cryptographic Creator Invitation Token (requires email token redemption)
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6 }}>
                <button type="button" className="admin-btn" onClick={() => setAddCreatorModal(false)}>Cancel</button>
                <button type="submit" className="admin-btn primary" disabled={saving}>
                  <UserPlus size={14} /> {saving ? 'Creating...' : 'Create Creator Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATOR PROFILE DETAILS & ACCESS */}
      {selectedCreator && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedCreator(null)}>
          <div className="admin-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <img src={selectedCreator.avatar || '/products/image-10.jpg'} alt={selectedCreator.name} style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }} />
                <div>
                  <h2 style={{ margin: 0, fontSize: 19 }}>{selectedCreator.name}</h2>
                  <div style={{ fontSize: 12.5, color: '#77685e' }}>{selectedCreator.email} · {selectedCreator.handle}</div>
                </div>
              </div>
              <button type="button" className="admin-icon-btn" onClick={() => setSelectedCreator(null)}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, background: '#faf6f0', padding: 14, borderRadius: 10, fontSize: 13, marginBottom: 14 }}>
              <div>Verified Email: <strong>{selectedCreator.verifiedEmail ? 'Yes' : 'No'}</strong></div>
              <div>Invitation: <strong>{selectedCreator.invitationStatus}</strong></div>
              <div>Approval: <strong>{selectedCreator.approvalStatus}</strong></div>
              <div>Account Access: <strong>{selectedCreator.accountStatus}</strong></div>
              <div>Published Blends: <strong>{selectedCreator.publishedCount}</strong></div>
              <div>Total Sales: <strong>{inr(selectedCreator.totalSales)}</strong></div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {selectedCreator.email && (
                <button type="button" className="admin-btn" onClick={() => sendCreatorInvite(selectedCreator)}>
                  <Mail size={14} /> Send Invitation
                </button>
              )}
              {selectedCreator.accountStatus === 'active' ? (
                <button
                  type="button"
                  className="admin-btn"
                  style={{ color: '#a62b1c' }}
                  onClick={() => updateCreatorRecord(selectedCreator.id, { accountStatus: 'deactivated' }, 'Creator access deactivated (customer D2C account preserved).')}
                >
                  <ShieldAlert size={14} /> Revoke Creator Access
                </button>
              ) : (
                <button
                  type="button"
                  className="admin-btn primary"
                  onClick={() => updateCreatorRecord(selectedCreator.id, { accountStatus: 'active', approvalStatus: 'approved', verifyAndBind: true, verifiedEmail: true }, 'Creator access activated & verified.')}
                >
                  <ShieldCheck size={14} /> Activate & Verify Access
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FULL SUBMISSION REVIEW, EDIT & PUBLISH */}
      {reviewItem && (
        <div className="admin-modal-backdrop" onClick={() => setReviewItem(null)}>
          <div className="admin-modal" style={{ maxWidth: 840, maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <span className="admin-eyebrow">CREATOR SUBMISSION #{reviewItem.id} · {reviewItem.creatorName}</span>
                <h2 style={{ margin: '2px 0 0', fontSize: 20 }}>Review, Edit & Publish Product</h2>
              </div>
              <button type="button" className="admin-icon-btn" onClick={() => setReviewItem(null)}><X size={18} /></button>
            </div>

            <div className="admin-form-grid" style={{ marginBottom: 14 }}>
              <div className="admin-field">
                <label>Product Name</label>
                <input value={reviewItem.editName} onChange={(e) => setReviewItem({ ...reviewItem, editName: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Category</label>
                <select value={reviewItem.editCategory} onChange={(e) => setReviewItem({ ...reviewItem, editCategory: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Approved Selling Price (₹)</label>
                <input type="number" value={reviewItem.editPrice} onChange={(e) => setReviewItem({ ...reviewItem, editPrice: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Approved Product Image</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <img src={reviewItem.editImages?.[0]} alt="Preview" style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover' }} />
                  <label className="admin-btn sm" style={{ cursor: 'pointer', margin: 0 }}>
                    <Upload size={13} /> Replace Image
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => replaceReviewImage(e.target.files?.[0])} />
                  </label>
                </div>
              </div>
              <div className="admin-field wide">
                <label>Product Description</label>
                <textarea rows="3" value={reviewItem.editDescription} onChange={(e) => setReviewItem({ ...reviewItem, editDescription: e.target.value })} />
              </div>
            </div>

            {reviewItem.editVideoUrl && (
              <div style={{ marginBottom: 12, padding: 10, background: '#faf6f0', borderRadius: 8, fontSize: 12.5 }}>
                <Film size={14} style={{ verticalAlign: -2 }} /> Creator Video: <code>{reviewItem.editVideoUrl}</code>
              </div>
            )}

            <div className="admin-form-grid" style={{ marginBottom: 14 }}>
              <div className="admin-field">
                <label><MessageSquare size={13} /> Feedback / Requested Revisions</label>
                <textarea rows="2" value={reviewItem.editFeedback} onChange={(e) => setReviewItem({ ...reviewItem, editFeedback: e.target.value })} placeholder="Required when requesting revisions..." />
              </div>
              <div className="admin-field">
                <label>Rejection Reason</label>
                <textarea rows="2" value={reviewItem.editRejection} onChange={(e) => setReviewItem({ ...reviewItem, editRejection: e.target.value })} placeholder="Required when rejecting..." />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid #eadfd1' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="admin-btn sm" disabled={saving} onClick={() => submitReviewAction('Under Review')}>Mark Under Review</button>
                <button type="button" className="admin-btn sm" style={{ color: '#8c5a08' }} disabled={saving} onClick={() => submitReviewAction('Changes Requested')}>Request Revisions</button>
                <button type="button" className="admin-btn sm" style={{ color: '#a62b1c' }} disabled={saving} onClick={() => submitReviewAction('Rejected')}>Reject</button>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="admin-btn" disabled={saving} onClick={() => submitReviewAction('Approved')}>Approve</button>
                <button type="button" className="admin-btn primary" disabled={saving} onClick={() => submitReviewAction('Published')}>
                  <Globe size={14} /> Approve & Publish to Store
                </button>
              </div>
            </div>

            {reviewItem.approvalHistory?.length > 0 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #f0e8dc' }}>
                <h4 style={{ margin: '0 0 8px', fontSize: 13 }}>Original Submission & Revision History</h4>
                {reviewItem.approvalHistory.map((h) => (
                  <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid #f6f0e8' }}>
                    <span><strong>{h.toStatus}</strong> · {h.comment} ({h.actorEmail})</span>
                    <span style={{ color: '#77685e' }}>{fmtDate(h.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
