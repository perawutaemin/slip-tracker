import { useState } from 'react';

/**
 * ธนาคาร / กระเป๋าเงิน + โลโก้ (โหลดจากเน็ต: github.com/casperstack/thai-banks-logo ผ่าน jsDelivr)
 * โหลดโลโก้ไม่ได้ (เช่น ออฟไลน์) → แสดงตราสีประจำแบรนด์ + ตัวย่อแทน
 */
const LOGO_CDN = 'https://cdn.jsdelivr.net/gh/casperstack/thai-banks-logo@4508cd474030105e5bed1d4070e9c6b5284793b7/icons/';

// name = ชื่อที่ใช้ในชื่อบัญชี (ตัวอ่านสลิปตั้งเป็น "กรุงไทย 3915" ฯลฯ), match = คำที่ใช้เดาธนาคารจากชื่อบัญชี
export const BANKS = [
  { code: 'KTB', name: 'กรุงไทย', short: 'KTB', bg: '#1ba5e1', match: /^(กรุงไทย|ktb|krungthai)/i },
  { code: 'KBANK', name: 'กสิกรไทย', short: 'K', bg: '#138f2d', match: /^(กสิกร|kbank|kasikorn|k\s?plus)/i },
  { code: 'SCB', name: 'ไทยพาณิชย์', short: 'SCB', bg: '#4e2a84', match: /^(ไทยพาณิชย์|scb)/i },
  { code: 'BBL', name: 'กรุงเทพ', short: 'BBL', bg: '#1e4598', match: /^(กรุงเทพ|bbl|bangkok\s?bank|บัวหลวง)/i },
  { code: 'BAY', name: 'กรุงศรี', short: 'BAY', bg: '#fec43b', fg: '#4d3a00', match: /^(กรุงศรี|bay|krungsri)/i },
  { code: 'TTB', name: 'ทีทีบี', short: 'ttb', bg: '#0050f0', match: /^(ทีทีบี|ttb|ทหารไทย|ธนชาต)/i },
  { code: 'GSB', name: 'ออมสิน', short: 'GSB', bg: '#eb198d', match: /^(ออมสิน|gsb|mymo)/i },
  { code: 'BAAC', name: 'ธ.ก.ส.', short: 'ธกส', bg: '#4b9b1d', match: /^(ธ\.?ก\.?ส|baac)/i },
  { code: 'GHB', name: 'ธอส.', short: 'GHB', bg: '#f57d23', match: /^(ธอส|อาคารสงเคราะห์|ghb)/i },
  { code: 'KKP', name: 'เกียรตินาคินภัทร', short: 'KKP', bg: '#635f98', match: /^(เกียรตินาคิน|kkp)/i },
  { code: 'CIMB', name: 'ซีไอเอ็มบี', short: 'CIMB', bg: '#7e2f36', match: /^(ซีไอเอ็มบี|cimb)/i },
  { code: 'UOB', name: 'ยูโอบี', short: 'UOB', bg: '#0b3979', match: /^(ยูโอบี|uob)/i },
  { code: 'TISCO', name: 'ทิสโก้', short: 'TSC', bg: '#12549f', match: /^(ทิสโก้|tisco)/i },
  { code: 'LHB', name: 'แลนด์ แอนด์ เฮ้าส์', short: 'LHB', bg: '#6d6e71', match: /^(แลนด์|lh\s?bank|lhb)/i },
  { code: 'TCRB', name: 'ไทยเครดิต', short: 'TCR', bg: '#ff6f00', match: /^(ไทยเครดิต|tcrb)/i },
  { code: 'IBANK', name: 'อิสลามแห่งประเทศไทย', short: 'IB', bg: '#184615', match: /^(อิสลาม|ibank)/i },
  { code: 'ICBC', name: 'ไอซีบีซี', short: 'ICBC', bg: '#c50f1c', match: /^(ไอซีบีซี|icbc)/i },
  { code: 'CITI', name: 'ซิตี้แบงก์', short: 'CITI', bg: '#1583c6', match: /^(ซิตี้|citi)/i },
  { code: 'HSBC', name: 'เอชเอสบีซี', short: 'HSBC', bg: '#db0011', match: /^(เอชเอสบีซี|hsbc)/i },
  { code: 'TrueMoney', name: 'TrueMoney', short: 'TMN', bg: '#ff8300', match: /^(truemoney|true\s?money|ทรูมันนี่)/i },
  { code: 'PromptPay', name: 'พร้อมเพย์', short: 'PP', bg: '#1a3f6b', match: /^(พร้อมเพย์|promptpay)/i },
  { code: 'CASH', name: 'เงินสด', short: '฿', bg: '#0ca30c', match: /^(เงินสด|cash)/i, noLogo: true }
];
const BY_CODE = Object.fromEntries(BANKS.map((b) => [b.code, b]));

// ธนาคารที่ผู้ใช้เลือกให้แต่ละบัญชี (บัญชีที่ตั้งชื่อเอง เช่น "เงินเดือน") — ตั้งจาก buildModel
let WALLET_BANKS = {};
export function setWalletBanks(map) { WALLET_BANKS = map || {}; }

/** ธนาคารของบัญชี: ที่ผู้ใช้เลือกไว้ก่อน ไม่งั้นเดาจากชื่อบัญชี */
export function bankOf(name) {
  const code = WALLET_BANKS[name];
  if (code && BY_CODE[code]) return BY_CODE[code];
  const n = String(name || '').trim();
  return BANKS.find((b) => b.match.test(n)) || null;
}

export function brandOf(name) {
  const b = bankOf(name);
  if (b) return { ...b, fg: b.fg || '#ffffff', src: b.noLogo ? null : LOGO_CDN + b.code + '.png' };
  return { code: null, short: String(name || '').trim().slice(0, 2) || '?', bg: '#898781', fg: '#ffffff', src: null };
}

const failed = new Set();

export function WalletLogo({ name, size = 36 }) {
  const b = brandOf(name);
  const [broken, setBroken] = useState(!b.src || failed.has(b.src));
  const style = { width: size, height: size, borderRadius: size * 0.28 };
  if (!broken && b.src) {
    return (
      <img
        className="wlogo"
        src={b.src}
        alt=""
        loading="lazy"
        style={style}
        onError={() => { failed.add(b.src); setBroken(true); }}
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
