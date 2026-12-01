import { useEffect, useId, useRef, useState } from 'react';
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
  const gid = 'g' + useId().replace(/:/g, '');
  const H = 190;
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
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--series)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {hover !== null && <rect x={xOf(hover) - slot / 2} y={padT} width={slot} height={plotH} className="band" />}
        {areaPath && <path d={areaPath} fill={`url(#${gid})`} />}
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
          <div className="tt-value">{baht(values[hover])}</div>
          <div className="tt-label">{hover + 1} {TH_MONTHS_SHORT[m - 1]}</div>
        </div>
      )}
    </div>
  );
}

/** จำนวนเงินแบบ ฿ ตัวเล็กยกขึ้น เหมือนแอปการเงินทั่วไป */
export function Money({ v, hide = false }) {
  const s = baht(v);
  const i = s.indexOf('฿');
  return <>{s.slice(0, i)}<span className="cur">฿</span>{hide ? '••••••' : s.slice(i + 1)}</>;
}

/** การ์ดหมวดสีสด (หน้าแรก) — แตะเพื่อค้นหารายการในหมวดนั้น */
export function CategoryTiles({ rows, onPick }) {
  if (!rows.length) return null;
  return (
    <>
    <h2 className="sec-title">ใช้มากที่สุดเดือนนี้</h2>
    <div className="tiles">
      {rows.slice(0, 4).map((r) => {
        const { Icon, color } = catMeta(r.category);
        return (
          <button key={r.category} className="tile" style={{ '--c': color }} onClick={() => onPick(r.category)}>
            <span className="tile-icon"><Icon size={18} strokeWidth={2.2} /></span>
            <span className="tile-name">{r.category}</span>
            <b className="tile-amt"><Money v={r.amount} /></b>
          </button>
        );
      })}
    </div>
    </>
  );
}

/** รายจ่ายแยกหมวด — แถบสีซ้อนตามสัดส่วน + การ์ดหมวด แตะเพื่อกรองรายการ */
export function CategoryBars({ rows, total, active, onPick }) {
  if (!rows.length) return <p className="muted small">ยังไม่มีรายจ่ายในเดือนนี้</p>;
  return (
    <>
      <div className="stack" aria-hidden="true">
        {rows.map((r) => (
          <span key={r.category} className={active && active !== r.category ? 'dim' : ''}
            style={{ flexGrow: r.amount, background: catMeta(r.category).color }} />
        ))}
      </div>
      <ul className="catcards">
        {rows.map((r) => {
          const { Icon, color } = catMeta(r.category);
          return (
            <li key={r.category}>
              <button
                className={'catcard' + (active === r.category ? ' active' : '') + (active && active !== r.category ? ' dim' : '')}
                style={{ '--c': color }}
                onClick={() => onPick(active === r.category ? null : r.category)}
                aria-pressed={active === r.category}
              >
                <span className="catcard-name"><Icon size={15} strokeWidth={2.4} /> {r.category}</span>
                <b><Money v={r.amount} /></b>
                <span className="muted tiny">{Math.round((r.amount / total) * 100)}% ของทั้งเดือน</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
