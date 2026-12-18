import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clock,
  IndianRupee,
  Package,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { adminFetch, inr } from './adminApi';
import { AnimatedMetric, DateFilterBar, EChartBox } from './AdminCharts';
import { DynamicAnalyticsPanel } from './DynamicAnalyticsPanel';

function DeltaChip({ pct }) {
  if (pct === null || pct === undefined) return <span className="bi-delta neutral">No prior data</span>;
  const up = pct >= 0;
  return (
    <span className={`bi-delta ${up ? 'up' : 'down'}`}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {up ? '+' : ''}{pct}%
    </span>
  );
}

export function AdminDashboardView({ navigate, setToast, onAlertCounts }) {
  const [preset, setPreset] = useState('30d');
  const [startDate, setStartDate] = useState(() => new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [channel, setChannel] = useState('ALL');
  const [chartTab, setChartTab] = useState('daily_revenue'); // daily_revenue | daily_orders | hourly
  const [bi, setBi] = useState(null);
  const [ops, setOps] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ preset, channel });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const [biRes, dashRes] = await Promise.all([
        adminFetch(`/api/admin/bi?${qs.toString()}`),
        adminFetch(`/api/admin/dashboard?range=30d&channel=${channel}`),
      ]);
      setBi(biRes);
      setOps(dashRes);
      onAlertCounts?.(dashRes.alerts || {});
    } catch (err) {
      setToast?.(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [preset, startDate, endDate, channel]);

  if (loading && !bi) {
    return (
      <div className="bi-page">
        <div className="adm-loading-grid">
          <div className="adm-skeleton" style={{ height: 120 }} />
          <div className="adm-skeleton" style={{ height: 120 }} />
          <div className="adm-skeleton" style={{ height: 120 }} />
          <div className="adm-skeleton" style={{ height: 120 }} />
        </div>
        <div className="adm-skeleton" style={{ height: 320 }} />
      </div>
    );
  }
  if (!bi || !ops) return <div className="bi-section-card">Unable to load dashboard data.</div>;

  const { overview, dailySales, charts, products, recentOrders, window: win } = bi;
  const { alerts, inventoryHealth, activeBanners = [], activeCollections = [], recentActivity = [] } = ops;
  const { dailySeries, highestDay, hourlyActivity, peakHour, performance, comparisons } = dailySales;

  const hasRev = dailySeries.some((d) => d.revenue > 0 || d.prevRevenue > 0);
  const hasOrders = dailySeries.some((d) => d.orders > 0);

  const mainChartOption =
    chartTab === 'daily_revenue'
      ? {
          grid: { top: 28, right: 20, bottom: 32, left: 56 },
          legend: { top: 0, right: 0, textStyle: { fontSize: 12, color: '#6B5C53' } },
          tooltip: { trigger: 'axis' },
          xAxis: { type: 'category', data: dailySeries.map((d) => d.label), axisLine: { lineStyle: { color: '#E9E0D5' } }, axisLabel: { color: '#7D6E63', fontSize: 11 } },
          yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F2EBE1' } }, axisLabel: { color: '#7D6E63', fontSize: 11, formatter: (v) => (v >= 1000 ? `₹${(v / 1000).toFixed(1)}k` : `₹${v}`) } },
          series: [
            { name: 'Current Period (₹)', type: 'bar', barMaxWidth: 24, itemStyle: { color: '#B64B35', borderRadius: [4, 4, 0, 0] }, data: dailySeries.map((d) => d.revenue) },
            { name: 'Prior Period (₹)', type: 'line', smooth: true, symbolSize: 5, lineStyle: { width: 2, type: 'dashed', color: '#416B60' }, itemStyle: { color: '#416B60' }, data: dailySeries.map((d) => d.prevRevenue) },
          ],
        }
      : chartTab === 'daily_orders'
      ? {
          grid: { top: 28, right: 20, bottom: 32, left: 42 },
          legend: { top: 0, right: 0, textStyle: { fontSize: 12, color: '#6B5C53' } },
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
          xAxis: { type: 'category', data: dailySeries.map((d) => d.label), axisLine: { lineStyle: { color: '#E9E0D5' } }, axisLabel: { color: '#7D6E63', fontSize: 11 } },
          yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#F2EBE1' } }, axisLabel: { color: '#7D6E63', fontSize: 11 } },
          series: [
            { name: 'Completed', type: 'bar', stack: 'o', barMaxWidth: 20, itemStyle: { color: '#416B60' }, data: dailySeries.map((d) => d.completed) },
            { name: 'Pending / Active', type: 'bar', stack: 'o', barMaxWidth: 20, itemStyle: { color: '#D98218' }, data: dailySeries.map((d) => d.pending) },
            { name: 'Cancelled', type: 'bar', stack: 'o', barMaxWidth: 20, itemStyle: { color: '#C95D48', borderRadius: [4, 4, 0, 0] }, data: dailySeries.map((d) => d.cancelled) },
          ],
        }
      : {
          grid: { top: 24, right: 20, bottom: 32, left: 42 },
          tooltip: { trigger: 'axis' },
          xAxis: { type: 'category', data: hourlyActivity.map((h) => h.hour), axisLine: { lineStyle: { color: '#E9E0D5' } }, axisLabel: { color: '#7D6E63', fontSize: 10.5, interval: 2 } },
          yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#F2EBE1' } }, axisLabel: { color: '#7D6E63', fontSize: 11 } },
          series: [
            { name: 'Orders by Hour', type: 'line', smooth: true, areaStyle: { color: 'rgba(182, 75, 53, 0.14)' }, lineStyle: { width: 2.4, color: '#B64B35' }, itemStyle: { color: '#B64B35' }, data: hourlyActivity.map((h) => h.orders) },
          ],
        };

  const statusDonutOpt = {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { bottom: 0, textStyle: { fontSize: 11.5, color: '#6B5C53' } },
    series: [{ type: 'pie', radius: ['50%', '74%'], center: ['50%', '42%'], label: { show: false }, data: charts.orderStatusDist }],
  };

  const pendingQueue = [
    { label: 'B2B KYC Approvals', count: alerts.pendingB2bKyc || 0, path: '/admin/b2b' },
    { label: 'Low-Stock Ingredients', count: alerts.lowStockIngredients || 0, path: '/admin/inventory' },
    { label: 'Creator Applications', count: alerts.pendingCreators || 0, path: '/admin/creators' },
    { label: 'Open Support Tickets', count: alerts.openTickets || 0, path: '/admin/support' },
    { label: 'Refund Requests', count: alerts.pendingRefunds || 0, path: '/admin/payments' },
    { label: 'Batches Awaiting COA', count: alerts.batchesMissingCoa || 0, path: '/admin/quality' },
  ];

  const trendingCollection = activeCollections.find((c) => c.collectionType === 'trending_week') || activeCollections[0];

  const handleExportCsv = () => {
    if (!bi) return;
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const presetLabels = {
      today: 'Today',
      yesterday: 'Yesterday',
      '7d': 'Last 7 Days',
      '30d': 'Last 30 Days',
      this_month: 'This Month',
      last_month: 'Last Month',
      custom: 'Custom Range',
      all: 'All Time',
    };
    const rangeLabel = presetLabels[preset] || preset;
    const rows = [];
    rows.push(['BLENDSY EXECUTIVE DASHBOARD REPORT']);
    rows.push(['Range', rangeLabel, 'Window', `${win.startYmd} to ${win.endYmd}`, 'Channel', channel]);
    rows.push([]);
    rows.push(['KPI SUMMARY']);
    rows.push(['Metric', 'Value']);
    rows.push(['Total Revenue (INR)', overview.totalRevenue || 0]);
    rows.push(['Total Orders', overview.totalOrders || 0]);
    rows.push(['Average Order Value (INR)', overview.aov || 0]);
    rows.push(['Completed Orders', overview.completedOrders || 0]);
    rows.push(['Pending / Active Orders', overview.pendingOrders || 0]);
    rows.push(['Cancelled Orders', overview.cancelledOrders || 0]);
    rows.push(['Refunds (INR)', overview.refundAmount || 0]);
    rows.push(['Total Customers', overview.totalCustomers || 0]);
    rows.push([]);
    rows.push(['DAILY BREAKDOWN']);
    rows.push(['Date', 'Orders', 'Completed', 'Pending', 'Cancelled', 'Revenue (INR)']);
    (dailySeries || []).forEach((d) => {
      rows.push([d.date, d.orders || 0, d.completed || 0, d.pending || 0, d.cancelled || 0, d.revenue || 0]);
    });
    rows.push([]);
    rows.push(['ORDERS IN SELECTED PERIOD']);
    rows.push([
      'Order ID',
      'Date',
      'Customer Name',
      'Customer Email',
      'Channel',
      'Payment Method',
      'Payment Status',
      'Fulfilment Status',
      'Subtotal (INR)',
      'Discount (INR)',
      'GST (INR)',
      'Shipping (INR)',
      'Total (INR)',
    ]);
    const ordersToExport = Array.isArray(bi.exportOrders) ? bi.exportOrders : (recentOrders || []);
    ordersToExport.forEach((o) => {
      rows.push([
        o.id || '',
        String(o.created_at || o.createdAt || '').slice(0, 19).replace('T', ' '),
        o.customer_name || o.customerName || '',
        o.customer_email || o.customerEmail || '',
        o.channel || 'D2C',
        o.payment_method || o.paymentMethod || '',
        o.payment_status || o.paymentStatus || '',
        o.fulfilment_status || o.status || '',
        o.subtotal ?? '',
        o.discount ?? '',
        o.gst_tax ?? '',
        o.delivery_fee ?? '',
        o.total ?? 0,
      ]);
    });

    const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blendsy-dashboard-${preset}-${channel.toLowerCase()}-${String(win.startYmd || 'all').replace(/\s+/g, '-')}-to-${win.endYmd || 'now'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setToast?.(`Exported CSV for ${rangeLabel} (${ordersToExport.length} order(s)).`);
  };

  return (
    <div className="bi-page">
      {/* 1. HEADER & DATE FILTER CONTROLS */}
      <div className="adm-intro-bar">
        <div>
          <span className="adm-eyebrow">
            <Calendar size={11} style={{ verticalAlign: '-1px', marginRight: 5 }} />
            EXECUTIVE OVERVIEW · {win.startYmd} → {win.endYmd}
          </span>
          <h1>Business Command Centre</h1>
          <p>Live sales velocity, daily revenue trends, product performance, and customer health across BLENDSY.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="admin-btn" onClick={() => navigate('/admin/daily-sales')}>
            Daily Sales <ArrowUpRight size={14} />
          </button>
          <button type="button" className="admin-btn primary" onClick={() => navigate('/admin/products')}>
            Manage Products
          </button>
        </div>
      </div>

      <DateFilterBar
        preset={preset}
        setPreset={setPreset}
        startDate={startDate}
        setStartDate={setStartDate}
        endDate={endDate}
        setEndDate={setEndDate}
        channel={channel}
        setChannel={setChannel}
        onRefresh={load}
        onExportCsv={handleExportCsv}
        loading={loading}
      />

      {/* 2. PRIMARY EXECUTIVE KPI BAND (4 HERO METRICS WITH ANIMATED COUNTERS) */}
      <section className="bi-hero-kpis">
        <button type="button" className="bi-kpi-tile" onClick={() => navigate('/admin/revenue')}>
          <div className="bi-kpi-top">
            <span>Total Revenue</span>
            <IndianRupee size={16} color="#B64B35" />
          </div>
          <div className="bi-kpi-val"><AnimatedMetric value={overview.totalRevenue} format="inr" /></div>
          <div className="bi-kpi-foot">
            <DeltaChip pct={overview.revenueChangePct} />
            <small>Today: {inr(overview.todayRevenue)}</small>
          </div>
        </button>

        <button type="button" className="bi-kpi-tile" onClick={() => navigate('/admin/orders')}>
          <div className="bi-kpi-top">
            <span>Total Orders</span>
            <ShoppingBag size={16} color="#416B60" />
          </div>
          <div className="bi-kpi-val"><AnimatedMetric value={overview.totalOrders} /></div>
          <div className="bi-kpi-foot">
            <DeltaChip pct={overview.ordersChangePct} />
            <small>Today: {overview.todayOrders} · Pending: {overview.pendingOrders}</small>
          </div>
        </button>

        <button type="button" className="bi-kpi-tile" onClick={() => navigate('/admin/revenue')}>
          <div className="bi-kpi-top">
            <span>Average Order Value</span>
            <TrendingUp size={16} color="#D98218" />
          </div>
          <div className="bi-kpi-val"><AnimatedMetric value={overview.aov} format="inr" /></div>
          <div className="bi-kpi-foot">
            <DeltaChip pct={overview.aovChangePct} />
            <small>Conversion: {overview.conversionRate !== null ? `${overview.conversionRate}%` : 'Tracking'}</small>
          </div>
        </button>

        <button type="button" className="bi-kpi-tile" onClick={() => navigate('/admin/customer-analytics')}>
          <div className="bi-kpi-top">
            <span>Customers</span>
            <Users size={16} color="#29201D" />
          </div>
          <div className="bi-kpi-val"><AnimatedMetric value={overview.totalCustomers} /></div>
          <div className="bi-kpi-foot">
            <DeltaChip pct={overview.newCustomersChangePct} />
            <small>New: {overview.newCustomers} · Returning: {overview.returningCustomers}</small>
          </div>
        </button>
      </section>

      {/* 3. COMPACT OPERATIONAL HEALTH STRIP (NO REPETITIVE HEAVY CARDS) */}
      <section className="bi-stat-strip">
        <button type="button" className="bi-stat-cell clickable" onClick={() => navigate('/admin/daily-sales')}>
          <span>Today vs Yesterday</span>
          <strong>{inr(performance.today)}</strong>
          <DeltaChip pct={comparisons.todayVsYesterdayPct} />
        </button>
        <button type="button" className="bi-stat-cell clickable" onClick={() => navigate('/admin/orders')}>
          <span>Completed Orders</span>
          <strong style={{ color: '#416B60' }}>{overview.completedOrders}</strong>
          <small>Delivered successfully</small>
        </button>
        <button type="button" className="bi-stat-cell clickable" onClick={() => navigate('/admin/orders')}>
          <span>Pending / Active</span>
          <strong style={{ color: '#D98218' }}>{overview.pendingOrders}</strong>
          <small>In fulfilment pipeline</small>
        </button>
        <button type="button" className="bi-stat-cell clickable" onClick={() => navigate('/admin/orders')}>
          <span>Cancelled</span>
          <strong style={{ color: overview.cancelledOrders > 0 ? '#B64B35' : undefined }}>{overview.cancelledOrders}</strong>
          <small>Returned: {overview.returnedOrders}</small>
        </button>
        <button type="button" className="bi-stat-cell clickable" onClick={() => navigate('/admin/payments')}>
          <span>Refunds</span>
          <strong>{inr(overview.refundAmount)}</strong>
          <small>{overview.refundCount} refund record(s)</small>
        </button>
      </section>

      {/* 4. DYNAMIC SPLIT-PANEL ANIMATED ANALYTICS STAGE */}
      <DynamicAnalyticsPanel bi={bi} navigate={navigate} />

      {/* 4B. HOURLY PEAK ACTIVITY + ACTION QUEUE */}
      <section className="bi-stage-grid">
        <div className="bi-section-card">
          <div className="bi-section-head">
            <div>
              <h2>Daily Activity &amp; Hourly Peaks</h2>
              <p>Inspect daily orders or 24-hour purchasing peaks across BLENDSY.</p>
            </div>
            <div className="adm-seg-group">
              <button type="button" className={chartTab === 'daily_orders' ? 'active' : ''} onClick={() => setChartTab('daily_orders')}>Daily Orders</button>
              <button type="button" className={chartTab === 'hourly' ? 'active' : ''} onClick={() => setChartTab('hourly')}>Hourly Peaks</button>
              <button type="button" className={chartTab === 'daily_revenue' ? 'active' : ''} onClick={() => setChartTab('daily_revenue')}>Daily Revenue</button>
            </div>
          </div>

          <EChartBox
            option={mainChartOption}
            height={260}
            empty={chartTab === 'daily_revenue' ? !hasRev : !hasOrders}
            emptyText="No recorded sales in this date window yet. Real customer & B2B orders will chart automatically."
          />

          <div className="bi-chart-footer">
            <span>Avg Daily: <b>{inr(performance.avgDailyRevenue)}</b></span>
            <span>This Week: <b>{inr(performance.thisWeek)}</b></span>
            <span>Best Day: <b>{highestDay ? `${highestDay.label} (${inr(highestDay.revenue)})` : '—'}</b></span>
            <span>Peak Hour: <b>{peakHour ? `${peakHour.hour} (${peakHour.orders})` : '—'}</b></span>
          </div>
        </div>

        <div className="bi-section-card">
          <div className="bi-section-head">
            <div>
              <h2>Action Queue</h2>
              <p>Pending approvals &amp; stock alerts.</p>
            </div>
          </div>
          <div className="bi-queue-list">
            {pendingQueue.map((q) => (
              <button key={q.label} type="button" className="bi-queue-row" onClick={() => navigate(q.path)}>
                <span>{q.label}</span>
                <b className={q.count > 0 ? 'has-alert' : ''}>{q.count}</b>
              </button>
            ))}
          </div>
          {inventoryHealth?.lowStockList?.length > 0 && (
            <div className="bi-lowstock-callout">
              <AlertTriangle size={14} color="#B64B35" />
              <span><b>{inventoryHealth.lowStockList[0].name}</b> is low ({inventoryHealth.lowStockList[0].available_qty} {inventoryHealth.lowStockList[0].unit} left)</span>
              <button type="button" className="adm-link-btn" onClick={() => navigate('/admin/inventory')}>Restock</button>
            </div>
          )}
        </div>
      </section>

      {/* 5. ORDER STATUS DONUT + BEST-SELLING PRODUCTS */}
      <section className="bi-two-col">
        <div className="bi-section-card">
          <div className="bi-section-head">
            <div>
              <h2>Order Status Distribution</h2>
              <p>Live fulfilment stage mix across the selected range.</p>
            </div>
            <button type="button" className="adm-link-btn" onClick={() => navigate('/admin/orders')}>
              All Orders <ArrowRight size={14} />
            </button>
          </div>
          <EChartBox option={statusDonutOpt} height={240} empty={charts.orderStatusDist.length === 0} emptyText="No orders in this period yet." />
        </div>

        <div className="bi-section-card">
          <div className="bi-section-head">
            <div>
              <h2>Best-Selling Products</h2>
              <p>Top SKUs ranked by revenue &amp; units sold.</p>
            </div>
            <button type="button" className="adm-link-btn" onClick={() => navigate('/admin/product-performance')}>
              Full Product BI <ArrowRight size={14} />
            </button>
          </div>
          <div className="adm-prod-list">
            {products.bestSellers.slice(0, 5).map((p) => (
              <div key={p.id} className="adm-prod-row" onClick={() => navigate('/admin/product-performance')} style={{ cursor: 'pointer' }}>
                <img src={p.image} alt={p.name} className="admin-thumb" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{p.name}</b>
                  <div style={{ fontSize: 12, color: '#7D6E63' }}>{p.units} sold · Stock: {p.stockQty}</div>
                </div>
                <b>{inr(p.revenue)}</b>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. RECENT ORDERS TABLE */}
      <section className="bi-section-card">
        <div className="bi-section-head">
          <div>
            <h2>Recent Orders</h2>
            <p>Latest customer &amp; wholesale orders — click any row to manage fulfilment.</p>
          </div>
          <button type="button" className="adm-link-btn" onClick={() => navigate('/admin/orders')}>
            Manage Orders <ArrowRight size={14} />
          </button>
        </div>
        {recentOrders.length === 0 ? (
          <div className="adm-empty-banner compact">
            <Package size={18} />
            <div><b>No orders in this date window</b><p>Adjust the date range above or view all historical orders.</p></div>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>Order ID</th><th>Customer</th><th>Channel</th><th>Total</th><th>Payment</th><th>Fulfilment</th><th>Date</th></tr>
              </thead>
              <tbody>
                {recentOrders.map((o) => (
                  <tr key={o.id} onClick={() => navigate('/admin/orders', { orderId: o.id })} style={{ cursor: 'pointer' }}>
                    <td><b>{o.id}</b></td>
                    <td>{o.customer_name}</td>
                    <td><span className="admin-pill">{o.channel}</span></td>
                    <td><b>{inr(o.total)}</b></td>
                    <td><span className={`admin-pill ${o.payment_status === 'Successful' || o.payment_status === 'Sandbox Verified' ? 'green' : 'amber'}`}>{o.payment_status}</span></td>
                    <td><span className={`admin-pill ${o.fulfilment_status === 'Delivered' ? 'green' : o.fulfilment_status === 'Cancelled' ? 'red' : 'amber'}`}>{o.fulfilment_status}</span></td>
                    <td style={{ fontSize: 12, color: '#7D6E63' }}>{o.created_at.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 7. STOREFRONT PUBLISHING + RECENT AUDIT ACTIVITY */}
      <section className="bi-two-col">
        <div className="bi-section-card">
          <div className="bi-section-head">
            <div>
              <h2>Live Storefront Content</h2>
              <p>{activeBanners.length} active banners · {trendingCollection?.items?.length || 0} weekly trending picks.</p>
            </div>
            <button type="button" className="adm-link-btn" onClick={() => navigate('/admin/content')}>
              Content Studio <ArrowRight size={14} />
            </button>
          </div>
          <div className="adm-prod-list">
            {activeBanners.slice(0, 3).map((b) => (
              <div key={b.id} className="adm-prod-row" onClick={() => navigate('/admin/content')} style={{ cursor: 'pointer' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{b.title}</b>
                  <div style={{ fontSize: 11.5, color: '#7D6E63' }}>{b.portal} · {b.placement}</div>
                </div>
                <span className="admin-pill green">{b.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bi-section-card">
          <div className="bi-section-head">
            <div>
              <h2>Recent Admin Activity</h2>
              <p>Audited staff actions across BLENDSY.</p>
            </div>
            <button type="button" className="adm-link-btn" onClick={() => navigate('/admin/logs')}>
              Full Audit Log <ArrowRight size={14} />
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <div className="adm-empty-banner compact"><Activity size={18} /><div><b>No recent admin actions yet.</b></div></div>
          ) : (
            <div className="adm-timeline">
              {recentActivity.slice(0, 5).map((a) => (
                <div className="adm-tl-item" key={a.id}>
                  <i className="adm-tl-dot" />
                  <div className="adm-tl-body">
                    <div className="adm-tl-top">
                      <b>{a.action.replace(/_/g, ' ')}</b>
                      <span>{a.created_at.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <small>{a.admin_email} · {a.entity_type} #{a.entity_id}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
