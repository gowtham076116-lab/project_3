import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Calendar, Download, RefreshCw } from 'lucide-react';
import { inr } from './adminApi';

export const SPICE_COLORS = ['#B64B35', '#416B60', '#D98218', '#29201D', '#8C6D58', '#6B8F71', '#C87D55'];

export function AnimatedMetric({ value = 0, format = 'number', suffix = '' }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || prevRef.current === target) {
      setDisplay(target);
      prevRef.current = target;
      return undefined;
    }
    const startVal = prevRef.current;
    const diff = target - startVal;
    const dur = 360;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(startVal + diff * eased));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  if (format === 'inr') return <>{inr(display)}</>;
  if (format === 'pct') return <>{display}%</>;
  return <>{display.toLocaleString('en-IN')}{suffix}</>;
}

export function EChartBox({
  option,
  height = 280,
  empty = false,
  emptyText = 'No recorded transactions in this date range yet.',
  onBarClick,
}) {
  const elRef = useRef(null);
  const chartRef = useRef(null);
  const clickRef = useRef(onBarClick);
  clickRef.current = onBarClick;

  useEffect(() => {
    if (!elRef.current) return undefined;
    const chart = echarts.init(elRef.current, null, { renderer: 'canvas' });
    chartRef.current = chart;
    chart.on('click', (params) => {
      clickRef.current?.(params);
    });
    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(elRef.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current || !option) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    chartRef.current.setOption(
      {
        color: SPICE_COLORS,
        animation: !reduced,
        animationDuration: reduced ? 0 : (option.animationDuration ?? 620),
        animationDurationUpdate: reduced ? 0 : (option.animationDurationUpdate ?? 480),
        animationEasing: option.animationEasing || 'cubicOut',
        animationEasingUpdate: option.animationEasingUpdate || 'cubicInOut',
        textStyle: { fontFamily: "'Comfortaa', sans-serif", color: '#5B4D45' },
        tooltip: {
          backgroundColor: '#29201D',
          borderColor: '#29201D',
          textStyle: { color: '#F8F5EF', fontSize: 12 },
          padding: [10, 14],
          ...(option.tooltip || {}),
        },
        ...option,
      },
      { notMerge: true }
    );
  }, [option]);

  return (
    <div className="bi-chart-wrap" style={{ position: 'relative', width: '100%', minHeight: height }}>
      <div ref={elRef} style={{ width: '100%', height }} />
      {empty && (
        <div className="bi-chart-empty-pill">
          <span>{emptyText}</span>
        </div>
      )}
    </div>
  );
}

const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'custom', label: 'Custom' },
  { id: 'all', label: 'All' },
];

export function DateFilterBar({
  preset,
  setPreset,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  channel,
  setChannel,
  onRefresh,
  onExportCsv,
  loading,
}) {
  return (
    <div className="bi-filter-bar">
      <div className="bi-filter-row">
        <div className="adm-seg-group" role="group" aria-label="Date range">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={preset === p.id ? 'active' : ''}
              onClick={() => setPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="adm-seg-group" role="group" aria-label="Sales channel">
            {['ALL', 'D2C', 'B2B'].map((ch) => (
              <button
                key={ch}
                type="button"
                className={channel === ch ? 'active' : ''}
                onClick={() => setChannel(ch)}
              >
                {ch === 'ALL' ? 'All Channels' : ch}
              </button>
            ))}
          </div>
          {onExportCsv && (
            <button
              type="button"
              className="admin-btn sm"
              onClick={onExportCsv}
              disabled={loading}
              title="Export filtered dashboard data as CSV"
              data-testid="dashboard-export-csv"
            >
              <Download size={14} /> Export CSV
            </button>
          )}
          <button type="button" className="adm-icon-btn" onClick={onRefresh} title="Refresh live data" aria-label="Refresh live data">
            <RefreshCw size={15} className={loading ? 'adm-spin' : ''} />
          </button>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="bi-custom-dates">
          <Calendar size={14} />
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="Start date" />
          <span>to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} aria-label="End date" />
        </div>
      )}
    </div>
  );
}
