import { useState } from 'react';

/**
 * โลโก้บัญชี: ถ้ามีไฟล์ app/public/logos/<slug>.png (คุณใส่เอง) จะใช้รูปนั้น
 * ถ้าไม่มี จะแสดงตราสีประจำแบรนด์ + ตัวย่อแทน
 */
const BRANDS = {
  'กรุงไทย': { slug: 'ktb', short: 'KTB', bg: '#1ba5e1', fg: '#ffffff' },
  'กรุงเทพ': { slug: 'bbl', short: 'BBL', bg: '#1e4598', fg: '#ffffff' },
  'TrueMoney': { slug: 'truemoney', short: 'TMN', bg: '#ff8300', fg: '#ffffff' },
  'กสิกร': { slug: 'kbank', short: 'K', bg: '#138f2d', fg: '#ffffff' },
  'ไทยพาณิชย์': { slug: 'scb', short: 'SCB', bg: '#4e2a84', fg: '#ffffff' },
  'เงินสด': { slug: 'cash', short: '฿', bg: '#0ca30c', fg: '#ffffff' }
};

export function brandOf(name) {
  const n = String(name || '');
  const key = BRANDS[n] ? n : Object.keys(BRANDS).find((k) => n.startsWith(k + ' '));
  if (key) return BRANDS[key];
  return { slug: null, short: n.trim().slice(0, 2) || '?', bg: '#898781', fg: '#ffffff' };
}

const missing = new Set();

export function WalletLogo({ name, size = 36 }) {
  const b = brandOf(name);
  const [failed, setFailed] = useState(!b.slug || missing.has(b.slug));
  const style = { width: size, height: size, borderRadius: size * 0.28 };
  if (!failed) {
    return (
      <img
        className="wlogo"
        src={`./logos/${b.slug}.png`}
        alt=""
        style={style}
        onError={() => { missing.add(b.slug); setFailed(true); }}
      />
    );
  }
  return (
    <span className="wlogo badge" aria-hidden="true"
      style={{ ...style, background: b.bg, color: b.fg, fontSize: size * (b.short.length > 2 ? 0.3 : 0.42) }}>
      {b.short}
    </span>
  );
}
