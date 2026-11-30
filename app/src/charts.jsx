import { useEffect, useRef, useState } from 'react';
import { baht, bahtShort, TH_MONTHS_SHORT } from './format.js';
import { catMeta, walletMeta } from './categories.js';

export function CatIcon({ name, size = 40, wallet = false }) {
  const m = wallet ? walletMeta(name) : catMeta(name);
  return (
    <span
      className="cat-icon"
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.5, background: `color-mix(in srgb, ${m.color} 18%, transparent)` }}
    >
      {m.icon}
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

// แท่งมุมบนโค้ง 4px ฐานตรงติดเส้นฐาน
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** รายจ่ายรายวันในเดือน — single series, hover/tap แสดง tooltip */
export function DailyChart({ ym, values, todayDay }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const H = 150;
  const padL = 34, padR = 4, padT = 8, padB = 20;
  const n = values.length;
  const plotW = width - padL - padR;
  const plotH = H - padT - padB;
  const max = niceMax(Math.max(...values, 0));
  const slot = plotW / n;
  const gap = 2;
  const bw = Math.max(2, slot - gap);
  const ticks = [0, max / 2, max];
  const [, m] = ym.split('-').map(Number);

  const pick = (clientX) => {
    const rect = ref.current.getBoundingClientRect();
    const i = Math.floor((clientX - rect.left - padL) / slot);
    setHover(i >= 0 && i < n ? i : null);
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
          const y = padT + plotH - (t / max) * plotH;
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} className={t === 0 ? 'axis' : 'grid'} />
              <text x={padL - 6} y={y + 4} className="tick" textAnchor="end">{bahtShort(t)}</text>
            </g>
          );
        })}
        {values.map((v, i) => {
          const h = (v / max) * plotH;
          const x = padL + i * slot + gap / 2;
          return (
            <path
              key={i}
              d={barPath(x, padT + plotH - h, bw, h)}
              className={'bar' + (hover !== null && hover !== i ? ' dim' : '')}
            />
          );
        })}
        {[1, 8, 15, 22, n].map((d) => (
          <text key={d} x={padL + (d - 0.5) * slot} y={H - 4} className={'tick' + (d === todayDay ? ' strong' : '')} textAnchor="middle">
            {d}
          </text>
        ))}
      </svg>
      {hover !== null && (
        <div
          className="tooltip"
          style={{ left: Math.min(Math.max(padL + (hover + 0.5) * slot, 60), width - 60) }}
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
