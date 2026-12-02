// เก็บข้อมูลไว้ในเครื่องของแต่ละคน (ไม่ต้องมี Google Sheet / token)
// ใช้ตัวอ่านสลิปตัวเดียวกับฝั่ง Apps Script (apps-script/Parser.js) จึงอ่านสลิปได้เหมือนเดิม
import parserSrc from '../../apps-script/Parser.js?raw';

const DB_KEY = 'slip-tracker:local-db';

// Parser.js เขียนแบบ Apps Script (ฟังก์ชัน global) — ห่อแล้วดึง parseSlip ออกมา
const { parseSlip } = new Function(`${parserSrc}\nreturn { parseSlip };`)();

// คำค้น → หมวด (เหมือน DEFAULT_RULES ใน Code.js)
const RULES = [
  ['7-eleven', 'อาหาร/ของใช้'], ['เซเว่น', 'อาหาร/ของใช้'], ['lotus', 'อาหาร/ของใช้'], ['โลตัส', 'อาหาร/ของใช้'],
  ['big c', 'อาหาร/ของใช้'], ['บิ๊กซี', 'อาหาร/ของใช้'], ['makro', 'อาหาร/ของใช้'], ['แม็คโคร', 'อาหาร/ของใช้'],
  ['grab', 'เดินทาง'], ['lineman', 'อาหาร/ของใช้'], ['bolt', 'เดินทาง'], ['bts', 'เดินทาง'], ['mrt', 'เดินทาง'],
  ['ptt', 'น้ำมัน'], ['ปตท', 'น้ำมัน'], ['bangchak', 'น้ำมัน'], ['บางจาก', 'น้ำมัน'], ['shell', 'น้ำมัน'],
  ['shopee', 'ช้อปปิ้ง'], ['lazada', 'ช้อปปิ้ง'],
  ['การไฟฟ้า', 'ค่าน้ำค่าไฟ'], ['การประปา', 'ค่าน้ำค่าไฟ'], ['ais', 'โทรศัพท์/เน็ต'], ['true move', 'โทรศัพท์/เน็ต'], ['dtac', 'โทรศัพท์/เน็ต'],
  ['netflix', 'บันเทิง'], ['spotify', 'บันเทิง'], ['youtube', 'บันเทิง']
];
const BASE_CATS = ['อาหาร/ของใช้', 'เดินทาง', 'น้ำมัน', 'ช้อปปิ้ง', 'ค่าน้ำค่าไฟ', 'โทรศัพท์/เน็ต', 'บันเทิง', 'สุขภาพ', 'ที่พัก'];
const FIXED_CATS = ['อื่นๆ', 'โอนระหว่างบัญชี', 'เงินเดือน', 'รายรับอื่นๆ'];
const PROTECTED = ['อื่นๆ', 'โอนระหว่างบัญชี', 'รายรับอื่นๆ'];
const TYPES = ['รายจ่าย', 'รายรับ', 'โอนระหว่างบัญชี'];

function emptyDb() {
  return { version: 3, transactions: [], budgets: {}, wallets: {}, owners: '', aliases: {}, promptpay: {}, custom: [], hidden: [], learned: [], walletBanks: {} };
}

export function loadDb() {
  try {
    const d = JSON.parse(localStorage.getItem(DB_KEY));
    if (d && Array.isArray(d.transactions)) return upgrade({ ...emptyDb(), ...d });
  } catch { /* ignore */ }
  return emptyDb();
}

function upgrade(db) {
  if (!Array.isArray(db.learned)) db.learned = [];
  if (!db.walletBanks) db.walletBanks = {};
  if (db.version >= 3) return db;
  if (db.version < 2) fillPayees(db);
  // v3: เลิกใช้หมวด "เดินทาง/เดลิเวอรี" → รวมเข้า "เดินทาง"
  const OLD = 'เดินทาง/เดลิเวอรี', NEW = 'เดินทาง';
  db.transactions.forEach((t) => { if (t.category === OLD) t.category = NEW; });
  db.learned.forEach((l) => { if (l.category === OLD) l.category = NEW; });
  if (db.budgets[OLD] !== undefined) { db.budgets[NEW] = (db.budgets[NEW] || 0) + db.budgets[OLD]; delete db.budgets[OLD]; }
  db.custom = db.custom.filter((c) => c !== OLD);
  db.version = 3;
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* ignore */ }
  return db;
}

// v2: ตัวอ่านหาชื่อผู้รับได้แม้สลิปไม่มีคำว่า "ไปยัง" → เติมชื่อให้สลิปเก่าที่ยังว่าง
function fillPayees(db) {
  for (const t of db.transactions) {
    if (t.counterparty || !t.text) continue;
    const r = parseSlip(t.text, { rules: RULES, ownerNames: owners(db), promptpay: db.promptpay });
    if (!r.counterparty) continue;
    t.counterparty = r.counterparty;
    if (t.category === 'อื่นๆ' && r.category) t.category = r.category;
  }
}

function saveDb(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new Error('พื้นที่ในเครื่องเต็ม — สำรองข้อมูลแล้วลบรายการเก่าออกบ้าง');
  }
}

export function hasLocalData() {
  return loadDb().transactions.length > 0;
}

function categories(db) {
  const out = [...new Set([...BASE_CATS, ...db.custom, ...FIXED_CATS])];
  return out.filter((c) => !db.hidden.includes(c));
}

/** หน้าตาเดียวกับที่ Apps Script ส่งให้ (action=list) */
export function listLocal() {
  const db = loadDb();
  return {
    ok: true,
    transactions: db.transactions.map(({ text, hash, ocrName, ...t }) => t),
    categories: categories(db),
    budgets: db.budgets,
    wallets: db.wallets,
    owners: db.owners,
    aliases: db.aliases,
    walletBanks: db.walletBanks
  };
}

/** ชื่อผู้รับว่าง หรือเป็นคำนำหน้าไทยตามด้วยอักษรอังกฤษ (OCR เดาผิด) → ควรอ่านซ้ำด้วยภาษาไทยอย่างเดียว */
export function needsThaiPass(text) {
  if (!/\d[\d,]*\.\d{2}/.test(text)) return false;
  const cp = parseSlip(text, { rules: RULES }).counterparty;
  return !cp || /^(นาย|นางสาว|นาง|น\.\s?ส)/.test(cp) && /[A-Za-z]{2,}/.test(cp);
}

/** มีรายการที่บันทึกจากรูปนี้ (hash ของไฟล์) อยู่แล้วไหม */
export function hasImage(hash) {
  return loadDb().transactions.some((t) => t.hash === hash);
}

/** ข้อความ OCR ของสลิป (ไว้ตรวจว่าแอปอ่านถูกไหม) */
export function slipText(key) {
  return loadDb().transactions.find((t) => t.key === key)?.text || '';
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const owners = (db) => String(db.owners || '').split(',').map((x) => x.trim()).filter(Boolean);

// ---------- จำชื่อที่ผู้ใช้แก้ ----------
// OCR อ่านชื่อไทยเพี้ยนไม่เหมือนกันทุกครั้ง (สระ/วรรณยุกต์) จึงเทียบแบบเหลือแต่พยัญชนะ แล้วดูความคล้าย
function nameKey(s) {
  return String(s || '').toLowerCase()
    .replace(/^(นาย|นางสาว|นาง|น\.\s?ส\.?|ด\.\s?ช\.|ด\.\s?ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/, '')
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\s.*"'”“]/g, ''); // ตัดสระบน/ล่าง วรรณยุกต์ ช่องว่าง
}

function similarity(a, b) {
  if (!a || !b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** ชื่อที่เคยแก้ไว้ซึ่งตรงกับชื่อจาก OCR นี้ (คล้ายกัน ≥ 75%) */
function recall(db, ocrName) {
  const k = nameKey(ocrName);
  if (k.length < 3) return null;
  let best = null, score = 0.75;
  for (const l of db.learned) {
    for (const cand of [l.from, nameKey(l.to)]) {
      const sc = similarity(k, cand);
      if (sc >= score) { best = l; score = sc; }
    }
  }
  return best;
}

function learn(db, ocrName, to, category) {
  const from = nameKey(ocrName);
  if (from.length < 3 || !to) return;
  const hit = db.learned.find((l) => l.from === from);
  if (hit) Object.assign(hit, { to, ...(category ? { category } : {}) });
  else db.learned.push({ from, to, ...(category ? { category } : {}) });
  // รายการอื่นที่ OCR อ่านชื่อนี้ได้แบบเดียวกันและยังไม่ได้แก้เอง → แก้ตามด้วย
  for (const t of db.transactions) {
    if (!t.ocrName || t.counterparty !== t.ocrName || similarity(nameKey(t.ocrName), from) < 0.75) continue;
    t.counterparty = to;
    if (category && t.category === 'อื่นๆ') t.category = category;
  }
}

/** อ่านข้อความสลิป → บันทึก (กันซ้ำด้วยเลขอ้างอิง หรือ วัน+เวลา+ยอด+บัญชี) */
function ingest(db, text, onlyYm, hash, thaiText) {
  if (!/\d[\d,]*\.\d{2}/.test(text)) return { status: 'ignored' };
  const r = parseSlip(text, { rules: RULES, ownerNames: owners(db), promptpay: db.promptpay });
  if (thaiText) {
    // ชื่อผู้รับจากการอ่านภาษาไทยล้วน (ส่วนอื่นใช้ผลไทย+อังกฤษ ซึ่งอ่านตัวเลขแม่นกว่า)
    const t = parseSlip(thaiText, { rules: RULES, ownerNames: owners(db), promptpay: db.promptpay });
    if (t.counterparty && !/[A-Za-z]{2,}/.test(t.counterparty)) {
      r.counterparty = t.counterparty;
      if (r.category === 'อื่นๆ' && t.category) r.category = t.category;
    }
  }
  const ocrName = r.counterparty || '';
  const known = ocrName && recall(db, ocrName);
  if (known) {
    r.counterparty = known.to;
    if (known.category) r.category = known.category;
  }
  if (db.hidden.includes(r.category)) r.category = 'อื่นๆ';
  if (!r.ok) {
    const slipish = /\d[\d,]*\.\d{2}\s*(บาท|THB)|฿\s*\d/.test(text) &&
      /สำเร็จ|รหัสอ้างอิง|เลขที่รายการ|ค่าธรรมเนียม|successful|reference/i.test(text);
    return { status: slipish ? 'unparsed' : 'ignored' };
  }
  if (onlyYm && r.date.slice(0, 7) !== onlyYm) return { status: 'old' };

  const key = r.ref ? `${r.account}|${r.ref}` : [r.account, r.date, r.time, r.amount].join('|');
  const hm = String(r.time || '').slice(0, 5);
  const dup = db.transactions.find((t) => t.key === key ||
    (hm && t.amount === r.amount && t.account === r.account && t.date === r.date && String(t.time || '').slice(0, 5) === hm));
  if (dup) return { status: 'duplicate' };

  db.transactions.push({
    date: r.date, time: r.time || '', type: r.type, amount: r.amount, counterparty: r.counterparty || '',
    category: r.category || 'อื่นๆ', account: r.account || 'ไม่ทราบ', ref: r.ref || '', key, note: '', ocrName,
    ...(r.type === 'โอนระหว่างบัญชี' && r.toAccount && r.toAccount !== r.account ? { toAccount: r.toAccount } : {}),
    text: thaiText ? `${text}\n---- อ่านซ้ำ (ไทย) ----\n${thaiText}` : text,
    ...(hash ? { hash } : {})
  });
  return { status: 'saved', amount: r.amount };
}

/** คำสั่งเดียวกับฝั่ง Apps Script แต่แก้ข้อมูลในเครื่อง */
export function mutateLocal(action, p) {
  const db = loadDb();
  let res = { ok: true };
  const find = () => db.transactions.find((t) => t.key === p.key);

  if (action === 'ingest') {
    res = { ok: true, ...ingest(db, String(p.text || ''), p.onlyYm, p.hash, p.thaiText) };
  } else if (action === 'add') {
    const amount = Number(p.amount);
    if (!(amount > 0)) throw new Error('จำนวนเงินไม่ถูกต้อง');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))) throw new Error('วันที่ไม่ถูกต้อง');
    const key = 'manual|' + uid();
    db.transactions.push({
      date: p.date, time: String(p.time || ''), type: TYPES.includes(p.type) ? p.type : 'รายจ่าย', amount,
      counterparty: String(p.counterparty || ''), category: String(p.category || 'อื่นๆ'),
      account: String(p.account || 'เงินสด'), ref: '', key, note: String(p.note || ''),
      ...(p.type === 'โอนระหว่างบัญชี' && p.toAccount ? { toAccount: String(p.toAccount) } : {})
    });
    res = { ok: true, key };
  } else if (action === 'update') {
    const t = find();
    if (!t) throw new Error('ไม่พบรายการ');
    // แก้ชื่อ/หมวดของรายการจากสลิป → จำไว้ใช้กับสลิปครั้งต่อไป
    const newName = p.counterparty !== undefined ? String(p.counterparty).trim() : t.counterparty;
    const catChanged = p.category !== undefined && p.category !== t.category;
    if (t.ocrName && newName && (newName !== t.counterparty || catChanged)) {
      learn(db, t.ocrName, newName, catChanged ? String(p.category) : undefined);
      res = { ok: true, learned: true };
    }
    for (const k of ['type', 'counterparty', 'category', 'account', 'note', 'date', 'time', 'toAccount']) if (p[k] !== undefined) t[k] = String(p[k]);
    if (t.type !== 'โอนระหว่างบัญชี' || !t.toAccount) delete t.toAccount;
    if (p.amount !== undefined) t.amount = Number(p.amount);
  } else if (action === 'delete') {
    db.transactions = db.transactions.filter((t) => t.key !== p.key);
  } else if (action === 'setBudget' || action === 'setWallet') {
    const store = action === 'setBudget' ? db.budgets : db.wallets;
    const k = action === 'setBudget' ? p.category : p.name;
    const v = action === 'setBudget' ? p.amount : p.opening;
    if (v === null || v === '' || v === undefined) delete store[k];
    else store[k] = Number(v);
  } else if (action === 'setWalletBank') {
    if (p.bank) db.walletBanks[String(p.name)] = String(p.bank);
    else delete db.walletBanks[String(p.name)];
  } else if (action === 'setOwners') {
    db.owners = String(p.names || '').split(',').map((x) => x.trim()).filter(Boolean).join(',');
  } else if (action === 'setAlias') {
    const acct = String(p.account || '').trim();
    const alias = String(p.alias || '').trim();
    if (alias && alias !== acct) db.aliases[acct] = alias;
    else delete db.aliases[acct];
  } else if (action === 'addCategory') {
    const name = String(p.name || '').trim();
    if (name && !db.custom.includes(name)) db.custom.push(name);
    db.hidden = db.hidden.filter((c) => c !== name);
  } else if (action === 'deleteCategory') {
    const name = String(p.name || '').trim();
    if (!name || PROTECTED.includes(name)) throw new Error('ลบหมวดนี้ไม่ได้');
    if (!db.hidden.includes(name)) db.hidden.push(name);
    db.custom = db.custom.filter((c) => c !== name);
    db.transactions.forEach((t) => { if (t.category === name) t.category = 'อื่นๆ'; });
  } else {
    throw new Error('คำสั่งไม่รองรับ: ' + action);
  }
  saveDb(db);
  return res;
}

// ---------- สำรอง / ย้ายข้อมูล ----------
export function exportBackup() {
  return JSON.stringify({ app: 'เงินไปไหน', exportedAt: new Date().toISOString(), ...loadDb() });
}

/** นำเข้าไฟล์สำรอง หรือข้อมูลจาก Google Sheet (หน้าตาแบบ action=list) — รวมกับของเดิม ไม่ลบอะไร */
export function importData(data) {
  const db = loadDb();
  const incoming = Array.isArray(data.transactions) ? data.transactions : [];
  const keys = new Set(db.transactions.map((t) => t.key));
  let added = 0;
  for (const t of incoming) {
    if (!t || !t.date || !(Number(t.amount) > 0)) continue;
    const key = t.key || 'import|' + uid();
    if (keys.has(key)) continue;
    keys.add(key);
    const category = t.category === 'เดินทาง/เดลิเวอรี' ? 'เดินทาง' : t.category;
    db.transactions.push({ ...t, category, amount: Number(t.amount), key });
    added++;
  }
  Object.assign(db.budgets, data.budgets || {});
  Object.assign(db.wallets, data.wallets || {});
  Object.assign(db.aliases, data.aliases || {});
  Object.assign(db.promptpay, data.promptpay || {});
  Object.assign(db.walletBanks, data.walletBanks || {});
  for (const l of data.learned || []) if (l && l.from && !db.learned.some((x) => x.from === l.from)) db.learned.push(l);
  if (!db.owners && data.owners) db.owners = String(data.owners);
  const known = new Set(categories(db));
  for (const c of data.custom || data.categories || []) if (!known.has(c) && !FIXED_CATS.includes(c)) db.custom.push(c);
  saveDb(db);
  return added;
}
