/**
 * Parser.js — แปลงข้อความ OCR จากสลิป (กรุงไทย / กรุงเทพ / TrueMoney / อื่นๆ) เป็นรายการ
 * ไม่มี dependency กับ Apps Script จึงทดสอบด้วย Node ได้ (ดู tests/)
 */

var THAI_MONTHS = {
  'มกราคม': 1, 'กุมภาพันธ์': 2, 'มีนาคม': 3, 'เมษายน': 4, 'พฤษภาคม': 5, 'มิถุนายน': 6,
  'กรกฎาคม': 7, 'สิงหาคม': 8, 'กันยายน': 9, 'ตุลาคม': 10, 'พฤศจิกายน': 11, 'ธันวาคม': 12,
  // ตัวย่อ (ตัดจุดออกแล้ว)
  'มค': 1, 'กพ': 2, 'มีค': 3, 'เมย': 4, 'พค': 5, 'มิย': 6,
  'กค': 7, 'สค': 8, 'กย': 9, 'ตค': 10, 'พย': 11, 'ธค': 12
};
var EN_MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
};

var SOURCES = {
  ktb: 'กรุงไทย',
  bbl: 'กรุงเทพ',
  tmn: 'TrueMoney'
};

var MONEY_RE = /(?:฿\s*)?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(?!\d)/g;
var FEE_RE = /ค่าธรรมเนียม|fee/i;
var AMOUNT_KW_RE = /(จำนวนเงิน|ยอดเงิน|ยอดชำระ|ยอดรวม|จำนวน|amount|total)/i;
var REF_RE = /(?:รหัสอ้างอิง|เลขที่อ้างอิง|หมายเลขอ้างอิง|เลขอ้างอิง|เลขที่รายการ|รหัสรายการ|transaction\s*(?:id|no\.?)|ref(?:erence)?\.?\s*(?:no\.?|id|code)?)\s*[:：]?\s*([A-Za-z0-9]{6,})?/i;
var COUNTERPARTY_KW_RE = /^(?:ไปยัง|ไปที่|ผู้รับ(?:เงิน)?|ถึง|ชำระให้|ร้านค้า|ผู้ให้บริการ|to|merchant|biller)\s*[:：]?\s*(.*)$/i;
var INCOME_RE = /(รับเงิน|ได้รับเงิน|เงินเข้า|คืนเงิน|received|refund)/i;
var SELF_TRANSFER_RE = /(เติมเงิน(?:เข้า)?\s*(?:true\s*money|ทรูมันนี่|วอลเล็ท|wallet)|top\s*-?\s*up)/i;

function detectSource_(text, hint) {
  if (hint && SOURCES[hint]) return SOURCES[hint];
  // ธนาคารก่อน TrueMoney: สลิปธนาคารที่โอนเข้า TrueMoney มีคำว่า TrueMoney อยู่ด้วย
  if (/\bmKTB\d/.test(text) || /krungthai|กรุงไทย/i.test(text)) return SOURCES.ktb;
  if (/bangkok\s*bank|bualuang|บัวหลวง|ธนาคารกรุงเทพ/i.test(text)) return SOURCES.bbl;
  if (/true\s*money|ทรูมันนี่/i.test(text)) return SOURCES.tmn;
  return 'ไม่ทราบ';
}

// เลขท้าย 4 หลักของบัญชีต้นทาง เช่น "XXX-X-XX391-5" → "3915" (ดูช่วง "จาก" ... "ไปยัง" ก่อน)
var ACCT_RE = /[xX\d*•]{3}-[xX\d*•]-[xX\d*•]{2}(\d{3})-(\d)/;
function sourceLast4_(text) {
  var t = String(text || '');
  var from = t.search(/(^|\n)\s*(จาก|from)(?=\s|$|[:：])/i);
  var to = t.search(/(^|\n)\s*(ไปยัง|ไปที่|to)(?=\s|$|[:：])/i);
  var seg = from >= 0 ? t.slice(from, to > from ? to : undefined) : t;
  var m = seg.match(ACCT_RE) || (from >= 0 ? null : t.match(ACCT_RE));
  return m ? m[1] + m[2] : '';
}

function withLast4_(account, last4) {
  if (!last4 || account === 'ไม่ทราบ' || account === SOURCES.tmn) return account;
  return account + ' ' + last4;
}

function toNumber_(s) {
  return Number(String(s).replace(/,/g, ''));
}

function moneyIn_(line) {
  var out = [];
  var m;
  MONEY_RE.lastIndex = 0;
  while ((m = MONEY_RE.exec(line)) !== null) out.push(toNumber_(m[1]));
  return out;
}

function parseAmount_(lines) {
  // 1) หาบรรทัดที่มีคำว่า "จำนวนเงิน" ฯลฯ แล้วดูตัวเลขในบรรทัดนั้นหรือ 2 บรรทัดถัดไป
  for (var i = 0; i < lines.length; i++) {
    if (!AMOUNT_KW_RE.test(lines[i]) || FEE_RE.test(lines[i])) continue;
    for (var j = i; j < Math.min(i + 3, lines.length); j++) {
      if (j > i && FEE_RE.test(lines[j])) break;
      var nums = moneyIn_(lines[j]);
      if (nums.length) return nums[0];
    }
  }
  // 2) fallback: ตัวเลขทศนิยม 2 ตำแหน่งที่ตามด้วย "บาท/THB" หรือนำหน้าด้วย ฿ (ไม่เอาค่าธรรมเนียม) เลือกค่ามากสุด
  var best = null;
  lines.forEach(function (line) {
    if (FEE_RE.test(line)) return;
    if (!/บาท|thb|฿/i.test(line)) return;
    moneyIn_(line).forEach(function (n) { if (best === null || n > best) best = n; });
  });
  return best;
}

function normYear_(y, isThaiMonth) {
  y = Number(y);
  if (y >= 2400) return y - 543;            // พ.ศ. 4 หลัก
  if (y >= 1900) return y;                  // ค.ศ. 4 หลัก
  if (isThaiMonth) return 2500 + y - 543;   // พ.ศ. 2 หลัก เช่น 69 -> 2026
  return 2000 + y;                          // ค.ศ. 2 หลัก
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function parseDate_(text) {
  var t = text.replace(/\./g, '');
  var thaiKeys = Object.keys(THAI_MONTHS).sort(function (a, b) { return b.length - a.length; });
  var thaiRe = new RegExp('(\\d{1,2})\\s*(' + thaiKeys.join('|') + ')\\s*(\\d{4}|\\d{2})(?!\\d)');
  var m = t.match(thaiRe);
  if (m) return mkDate_(normYear_(m[3], true), THAI_MONTHS[m[2]], Number(m[1]));

  var enRe = /(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*,?\s*(\d{4}|\d{2})(?!\d)/i;
  m = t.match(enRe);
  if (m) return mkDate_(normYear_(m[3], false), EN_MONTHS[m[2].toLowerCase()], Number(m[1]));

  m = text.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)/);
  if (m) return mkDate_(normYear_(m[3], Number(m[3]) >= 50 && m[3].length === 2), Number(m[2]), Number(m[1]));
  return null;
}

// เลขอ้างอิงที่มีวันที่ฝังอยู่ เช่น C20261130633412638640 → 2026-11-30
function dateFromRef_(ref) {
  var m = String(ref || '').match(/(20\d\d)(0[1-9]|1[0-2])([0-3]\d)\d{4,}/);
  return m ? mkDate_(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

// OCR อ่านเดือนไทยเพี้ยน เช่น "30 W.a.2569 - 12:12" (พ.ย.) → ใช้วัน + ปี แล้วเดาเดือนที่ใกล้ปัจจุบันที่สุดที่ไม่เกินวันนี้
var OCR_MONTH_HINTS = [
  [/^[Wwพ]/, [5, 11]],          // พ.ค. / พ.ย.
  [/^[มuN]/, [1, 3, 6]],       // ม.ค. / มี.ค. / มิ.ย.
  [/^[กn]/, [2, 7, 9]],        // ก.พ. / ก.ค. / ก.ย.
  [/^[เl]/, [4]],               // เม.ย.
  [/^[สa]/, [8]],               // ส.ค.
  [/^[ตg0Oo]/, [10]],           // ต.ค. (OCR มักอ่านเป็น "0.A.")
  [/^[ธs]/, [12]]               // ธ.ค.
];

function fuzzyDate_(text, now) {
  var m = text.match(/(?:^|[^\d])([0-3]?\d)\s+((?:[^\s\d]|0(?=[.\s]))[^\s]{0,7}?)\s*(25\d\d|20\d\d)(?!\d)/);
  if (!m) return null;
  var day = Number(m[1]);
  var year = normYear_(m[3], false);
  var months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  for (var i = 0; i < OCR_MONTH_HINTS.length; i++) {
    if (OCR_MONTH_HINTS[i][0].test(m[2])) { months = OCR_MONTH_HINTS[i][1]; break; }
  }
  var limit = new Date(now.getTime() + 36 * 3600 * 1000); // เผื่อเขตเวลา
  var best = null;
  months.forEach(function (mo) {
    var dt = new Date(year, mo - 1, day);
    if (dt.getDate() !== day || dt > limit) return;
    if (!best || dt > best) best = dt;
  });
  return best ? mkDate_(best.getFullYear(), best.getMonth() + 1, best.getDate()) : null;
}

function mkDate_(y, mo, d) {
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return y + '-' + pad2_(mo) + '-' + pad2_(d);
}

function parseTime_(text) {
  var m = text.match(/(?:^|[^\d])([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*:\s*([0-5]\d))?(?!\d)/);
  if (!m) return '';
  return pad2_(Number(m[1])) + ':' + m[2] + (m[3] ? ':' + m[3] : '');
}

function parseRef_(lines) {
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(REF_RE);
    if (!m) continue;
    if (m[1] && /\d/.test(m[1])) return m[1];
    var next = (lines[i + 1] || '').replace(/\s/g, '');
    if (/^[A-Za-z0-9]{6,}$/.test(next) && /\d/.test(next)) return next;
  }
  return '';
}

function looksLikeAccount_(s) {
  return /^[xX\d\-\s*•]+$/.test(s) || /^(?:ธ\.|ธนาคาร|bank)/i.test(s);
}

// บรรทัดที่เป็นชื่อคน/ร้าน (ขึ้นต้นด้วยคำนำหน้า) — ใช้เมื่อสลิปไม่มีคำว่า "ไปยัง" หรือ OCR อ่านคำนั้นไม่ออก
var NAME_LINE_RE = /^(นาย|นางสาว|นาง|น\.\s?ส\.?|ด\.\s?ช\.|ด\.\s?ญ\.|บจก|บมจ|บริษัท|หจก|ร้าน|mr\.?|mrs\.?|ms\.?|miss)\s*\S/i;

function parseCounterparty_(lines) {
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(COUNTERPARTY_KW_RE);
    if (!m) continue;
    if (m[1] && !looksLikeAccount_(m[1])) return m[1].trim();
    for (var j = i + 1; j < Math.min(i + 3, lines.length); j++) {
      if (lines[j] && !looksLikeAccount_(lines[j])) return lines[j].trim();
    }
  }
  // OCR มักมีขยะจากไอคอนนำหน้า เช่น "-| ไปยัง" → ถ้าบรรทัดจบด้วยคำนำทาง ใช้บรรทัดถัดไป
  var cp = afterLabel_(lines, /(?:^|\s)(?:ไปยัง|ไปที่|ผู้รับ(?:เงิน)?|to)\s*[:：]?$/i);
  if (cp) return cp;
  // ไม่มีคำนำทาง: ชื่อแรกในสลิปคือผู้โอน ชื่อที่สองคือผู้รับ
  var names = lines.map(stripJunk_).filter(function (l) { return NAME_LINE_RE.test(l); });
  return names.length >= 2 ? names[1].trim() : '';
}

function afterLabel_(lines, re) {
  for (var i = 0; i < lines.length; i++) {
    if (!re.test(lines[i])) continue;
    for (var j = i + 1; j < Math.min(i + 3, lines.length); j++) {
      if (lines[j] && !looksLikeAccount_(lines[j])) return stripJunk_(lines[j]).trim();
    }
  }
  return '';
}

// ตัดขยะสั้นๆ หน้าชื่อ (เช่น "SY นาย...", "- ” นาย...") ให้เหลือตั้งแต่คำนำหน้าชื่อ
function stripJunk_(line) {
  var m = String(line).match(/^.{0,6}?\s((?:นาย|นางสาว|นาง|น\.\s?ส\.?|บจก|บมจ|บริษัท|หจก|ร้าน)\s*\S.*)$/);
  return m && !NAME_LINE_RE.test(line) ? m[1] : line;
}

// ชื่อผู้โอน (บรรทัดหลัง "จาก")
function parseSender_(lines) {
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(/^(?:จาก|from)\s*[:：]?\s*(.*)$/i);
    if (!m) continue;
    if (m[1] && !looksLikeAccount_(m[1])) return m[1].trim();
    for (var j = i + 1; j < Math.min(i + 3, lines.length); j++) {
      if (lines[j] && !looksLikeAccount_(lines[j])) return lines[j].trim();
    }
  }
  return afterLabel_(lines, /(?:^|\s)(?:จาก|from)\s*[:：]?$/i);
}

// บัญชีผู้รับ (ช่วง "ไปยัง" ... "จำนวนเงิน") — ใช้ตอนเป็นรายรับเข้าบัญชีเรา
function receiverAccount_(text, promptpay) {
  var t = String(text || '');
  var to = t.search(/(^|\n)\s*(ไปยัง|ไปที่|to)(?=\s|$|[:：])/i);
  if (to < 0) return '';
  var rest = t.slice(to);
  var end = rest.search(/(^|\n)\s*(จำนวนเงิน|จำนวน|amount)/i);
  var seg = end > 0 ? rest.slice(0, end) : rest;
  // พร้อมเพย์ (เบอร์/เลขบัตร) ไม่มีเลขบัญชี → ใช้ตาราง "เลขท้ายพร้อมเพย์ → บัญชี" ที่ผู้ใช้ตั้งไว้
  if (/พร้อมเพย์|prompt\s*pay/i.test(seg) && promptpay) {
    var pp = seg.match(/(?:[xX*•\d]{2,}[\s-]+){1,3}(\d{4})\s*(?:\n|$)/);
    if (pp && promptpay[pp[1]]) return promptpay[pp[1]];
  }
  var bank = detectSource_(seg.split('\n').slice(2).join('\n'), '');
  var m = seg.match(ACCT_RE);
  if (bank === 'ไม่ทราบ') return '';
  return withLast4_(bank, m ? m[1] + m[2] : '');
}

// ผู้รับเป็นวอลเล็ทของตัวเอง (เติมเงิน TrueMoney จากธนาคาร)
var TOPUP_RE = /^(ทรูมันนี่|true\s*money|truemoney)/i;
function isTopUp_(counterparty) {
  return TOPUP_RE.test(String(counterparty || '').trim());
}

// ---- ผู้รับเป็นเจ้าของบัญชีเอง (โอนย้ายเงินระหว่างบัญชีตัวเอง) ----
var TITLE_RE = /^(นาย|นางสาว|น\.ส\.|นาง|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i;

function normName_(s) {
  return String(s || '').toLowerCase().trim().replace(TITLE_RE, '').replace(/[\s.]/g, '');
}

/**
 * ตรงกับชื่อเจ้าของไหม — รองรับคำนำหน้า/ช่องว่างต่างกัน และชื่อที่ธนาคารปิดบางส่วน
 * เช่น owner "สมชาย ใจดี" ตรงกับ "นาย สมชาย ใจดี", "นายสมชาย ใ***", "สมชาย ใ*"
 */
function isOwner_(counterparty, ownerNames) {
  var cp = String(counterparty || '').trim();
  if (!cp) return false;
  var cpNorm = normName_(cp);
  var cpWords = cp.replace(TITLE_RE, '').split(/\s+/).filter(Boolean);
  return (ownerNames || []).some(function (owner) {
    owner = String(owner || '').trim();
    if (!owner) return false;
    if (cpNorm.indexOf(normName_(owner)) !== -1) return true;
    var ow = owner.replace(TITLE_RE, '').split(/\s+/).filter(Boolean);
    if (ow.length < 2 || cpWords.length < 2) return false;
    // ชื่อตรง + นามสกุลถูกปิด เช่น "เ***" — OCR มักอ่านตัวแรกเพี้ยนเป็น "1", "(", "[", "l"
    var masked = cpWords[1];
    if (cpWords[0].toLowerCase() !== ow[0].toLowerCase() || !/\*/.test(masked)) return false;
    var visible = masked.replace(/\*/g, '').trim();
    if (!visible || !/^[ก-ฮเแโใไa-z]/i.test(visible)) return true; // อ่านตัวแรกไม่ได้ → ใช้ชื่อต้นอย่างเดียว
    return ow[1].toLowerCase().indexOf(visible.toLowerCase()) === 0;
  });
}

// หมวดพื้นฐานเมื่อไม่ตรงกฎในแท็บ Categories (ดูจากชื่อร้าน/ผู้รับ)
var BUILTIN_CATEGORIES = [
  [/ข้าว|แกง|ก๋วยเตี๋ยว|อาหาร|ส้มตำ|หมูกระทะ|ชาบู|กาแฟ|coffee|cafe|คาเฟ่|ชานม|เบเกอรี่|ร้านน้ำ/i, 'อาหาร/ของใช้'],
  [/lawson|cj\b|cj\s*\d|cj more|family\s*mart|tops|7-?11|7-eleven|mini\s*big\s*c|ซุปเปอร์|มาร์ท|mart/i, 'อาหาร/ของใช้'],
  [/lineman|line man|robinhood|foodpanda/i, 'อาหาร/ของใช้'],
  [/grab|bolt|วิน|แท็กซี่|taxi/i, 'เดินทาง'],
  [/ptt|ปตท|bangchak|บางจาก|shell|caltex|esso|pt\s*station/i, 'น้ำมัน']
];

function categorize_(counterparty, text, rules) {
  var hay = (counterparty + '\n' + text).toLowerCase();
  for (var i = 0; i < (rules || []).length; i++) {
    var kw = String(rules[i][0] || '').trim().toLowerCase();
    if (kw && hay.indexOf(kw) !== -1) return String(rules[i][1]);
  }
  for (var j = 0; j < BUILTIN_CATEGORIES.length; j++) {
    if (BUILTIN_CATEGORIES[j][0].test(counterparty || '')) return BUILTIN_CATEGORIES[j][1];
  }
  return 'อื่นๆ';
}

/**
 * @param {string} text ข้อความ OCR
 * @param {{source?: string, rules?: Array<[string,string]>, ownerNames?: string[]}} opts
 */
function parseSlip(text, opts) {
  opts = opts || {};
  var lines = String(text || '')
    .split(/\r?\n/)
    .map(function (l) { return l.replace(/\s+/g, ' ').trim(); })
    .filter(Boolean);
  var joined = lines.join('\n');

  var amount = parseAmount_(lines);
  var ref = parseRef_(lines);
  var date = parseDate_(joined) || dateFromRef_(ref) || fuzzyDate_(joined, opts.now || new Date());
  var counterparty = parseCounterparty_(lines);

  var missing = [];
  if (amount === null) missing.push('amount');
  if (!date) missing.push('date');

  var type = INCOME_RE.test(joined) ? 'รายรับ' : 'รายจ่าย';
  var toOwner = isOwner_(counterparty, opts.ownerNames);
  var sender = parseSender_(lines);
  // คนอื่นโอนเข้าบัญชีเรา → รายรับ (คู่รายการ = ผู้โอน, บัญชี = บัญชีผู้รับของเรา)
  var incoming = toOwner && sender && !isOwner_(sender, opts.ownerNames);
  var isSelf = !incoming && (SELF_TRANSFER_RE.test(joined) || toOwner || isTopUp_(counterparty));
  if (isSelf) type = 'โอนระหว่างบัญชี';
  if (incoming) {
    return finish_({
      type: 'รายรับ', counterparty: sender, category: 'รายรับอื่นๆ',
      account: receiverAccount_(joined, opts.promptpay) || withLast4_(detectSource_(joined, opts.source), '')
    });
  }


  return finish_({
    type: type,
    counterparty: counterparty,
    category: isSelf ? 'โอนระหว่างบัญชี' : categorize_(counterparty, joined, opts.rules),
    toAccount: isSelf ? receiverAccount_(joined, opts.promptpay) : '',
    // ตัดชื่อผู้รับออกก่อนเดาบัญชี (เช่น กรุงไทย → ผู้รับ "ทรูมันนี่" ต้องเป็นบัญชีกรุงไทย ไม่ใช่ TrueMoney)
    account: withLast4_(detectSource_(counterparty ? joined.split(counterparty).join(' ') : joined, opts.source), sourceLast4_(joined))
  });

  function finish_(x) {
    return {
      ok: missing.length === 0,
      missing: missing,
      date: date,
      time: parseTime_(joined),
      type: x.type,
      amount: amount,
      counterparty: x.counterparty,
      category: x.category,
      account: x.account,
      toAccount: x.toAccount || '',
      ref: ref
    };
  }
}
