import { useEffect, useRef, useState } from 'react';
import { baht, bahtShort, TH_MONTHS_SHORT } from './format.js';
import { catMeta } from './categories.js';

export function CatIcon({ name, size = 40 }) {
  const { Icon, color } = catMeta(name);
  return (
    <span className="cat-icon" aria-hidden="true"
      style={{ width: size, height: size, color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  );
}

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceMax(v) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** รายจ่ายรายวันในเดือน — กราฟเส้น single series, hover/tap แสดง tooltip
 *  todayDay: ถ้าเป็นเดือนปัจจุบัน วันหลังจากวันนี้จะไม่ถูกวาด (ไม่ใช่ 0) */
export function DailyChart({ ym, values, todayDay }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const H = 160;
  const padL = 34, padR = 8, padT = 10, padB = 20;
  const n = values.length;
  const shown = todayDay ? Math.min(todayDay, n) : n;
  const plotW = width - padL - padR;
  const plotH = H - padT - padB;
  const max = niceMax(Math.max(...values.slice(0, shown), 0));
  const slot = plotW / n;
  const ticks = [0, max / 2, max];
  const [, m] = ym.split('-').map(Number);
  const xOf = (i) => padL + (i + 0.5) * slot;
  const yOf = (v) => padT + plotH - (v / max) * plotH;
  const base = padT + plotH;

  const pts = values.slice(0, shown).map((v, i) => [xOf(i), yOf(v)]);
  const linePath = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const areaPath = pts.length ? `${linePath}L${pts[pts.length - 1][0].toFixed(1)},${base}L${pts[0][0].toFixed(1)},${base}Z` : '';

  const pick = (clientX) => {
    const rect = ref.current.getBoundingClientRect();
    const i = Math.round((clientX - rect.left - padL) / slot - 0.5);
    setHover(i >= 0 && i < shown ? i : null);
  };

  return (
    <div className="chart" ref={ref}>
      <svg
        width={width}
        height={H}
        role="img"
        aria-label="รายจ่ายรายวัน"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => {
          const y = yOf(t);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} className={t === 0 ? 'axis' : 'grid'} />
              <text x={padL - 6} y={y + 4} className="tick" textAnchor="end">{bahtShort(t)}</text>
            </g>
          );
        })}
        {areaPath && <path d={areaPath} className="area" />}
        {linePath && <path d={linePath} className="line" />}
        {pts.length === 1 && <circle cx={pts[0][0]} cy={pts[0][1]} r={3} className="dot" />}
        {hover !== null && (
          <>
            <line x1={xOf(hover)} x2={xOf(hover)} y1={padT} y2={base} className="guide" />
            <circle cx={xOf(hover)} cy={yOf(values[hover])} r={4.5} className="dot" />
          </>
        )}
        {[1, 8, 15, 22, n].map((d) => (
          <text key={d} x={xOf(d - 1)} y={H - 4} className={'tick' + (d === todayDay ? ' strong' : '')} textAnchor="middle">
            {d}
          </text>
        ))}
      </svg>
      {hover !== null && (
        <div
          className="tooltip"
          style={{ left: Math.min(Math.max(xOf(hover), 60), width - 60) }}
        >
          <div className="tt-label">{hover + 1} {TH_MONTHS_SHORT[m - 1]}</div>
          <div className="tt-value">{baht(values[hover])}</div>
        </div>
      )}
    </div>
  );
}

/** รายจ่ายแยกหมวด — แท่งแนวนอน เรียงจากมากไปน้อย แตะเพื่อกรองรายการ */
export function CategoryBars({ rows, total, active, onPick }) {
  if (!rows.length) return <p className="muted small">ยังไม่มีรายจ่ายในเดือนนี้</p>;
  const max = rows[0].amount;
  return (
    <ul className="catbars">
      {rows.map((r) => (
        <li key={r.category}>
          <button
            className={'catbar' + (active === r.category ? ' active' : '') + (active && active !== r.category ? ' dim' : '')}
            onClick={() => onPick(active === r.category ? null : r.category)}
            aria-pressed={active === r.category}
          >
            <span className="catbar-head">
              <span className="catbar-name"><CatIcon name={r.category} size={24} /> {r.category}</span>
              <span className="catbar-val">
                {baht(r.amount)} <span className="muted">· {Math.round((r.amount / total) * 100)}%</span>
              </span>
            </span>
            <span className="track">
              <span className="fill" style={{ width: `${Math.max(1.5, (r.amount / max) * 100)}%` }} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
